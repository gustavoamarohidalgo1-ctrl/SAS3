-- migration-mode: expand
-- description: Entrega y aceptación de invitaciones mediante Supabase Auth.

alter table public.organization_invitations
  add column if not exists auth_user_id uuid references auth.users(id)
    on delete set null,
  add column if not exists delivery_status text not null default 'pending'
    check (delivery_status in ('pending', 'sent', 'failed')),
  add column if not exists delivery_error text,
  add column if not exists delivered_at timestamptz;

create or replace function public.accept_organization_invitation()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'team-member.accepted', 1,
declare
  current_actor_id uuid := auth.uid();
  current_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  invitation record;
  display_name text;
begin
  if current_actor_id is null or current_email = '' then
    raise exception 'La sesión no puede aceptar invitaciones.';
  end if;
  if exists (select 1 from public.profiles where id = current_actor_id) then
    return jsonb_build_object('accepted', false, 'existingProfile', true);
  end if;
  select pending.*
  into invitation
  from public.organization_invitations pending
  where pending.email = current_email
    and pending.accepted_at is null
    and pending.revoked_at is null
    and pending.delivery_status = 'sent'
    and pending.expires_at > clock_timestamp()
    and (pending.auth_user_id is null
      or pending.auth_user_id = current_actor_id)
  order by pending.created_at desc
  limit 1
  for update;
  if not found then
    raise exception 'La cuenta no tiene una invitación vigente.';
  end if;
  display_name := coalesce(
    nullif(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
    split_part(current_email, '@', 1)
  );
  insert into public.profiles (
    id, organization_id, full_name, role
  ) values (
    current_actor_id, invitation.organization_id, display_name, invitation.role
  );
  update public.organization_invitations
  set accepted_at = clock_timestamp(), auth_user_id = current_actor_id
  where id = invitation.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    invitation.organization_id, current_actor_id, 'team_member',
    current_actor_id, 'invitation_accepted',
    jsonb_build_object('role', invitation.role)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    invitation.organization_id, 'team_member', current_actor_id,
    'team-member.accepted', 1,
    jsonb_build_object('role', invitation.role)
  );
  return jsonb_build_object(
    'accepted', true,
    'organizationId', invitation.organization_id,
    'role', invitation.role
  );
end;
$$;

revoke all on function public.accept_organization_invitation()
from public, anon;
grant execute on function public.accept_organization_invitation()
to authenticated;

