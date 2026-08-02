-- migration-mode: expand
-- description: Invitaciones y roles autoritativos del equipo.

create table if not exists public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  email text not null,
  role public.member_role not null check (role <> 'owner'),
  token_hash text not null unique,
  invited_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, email)
);

alter table public.organization_invitations enable row level security;
create policy "administrators read invitations"
on public.organization_invitations for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
);

create or replace function public.execute_team_command(
  command_type text,
  requested_payload jsonb,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchors:
-- 'team-member.invited', 1,
-- 'team-member.role-changed', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_hash text;
  stored_hash text;
  stored_operation text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  entity_id uuid;
  selected_role public.member_role;
  normalized_email text;
  response jsonb;
  event_type text;
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden gestionar el equipo.';
  end if;
  if command_type not in ('invite_member', 'update_member_role') then
    raise exception 'El comando de equipo no existe.';
  end if;
  if length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  request_hash := encode(
    digest(concat_ws('|', command_type, requested_payload::text), 'sha256'),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values (current_org_id, idempotency_key, command_type, request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.request_hash, keys.operation, keys.response_body,
    keys.completed_at
  into stored_hash, stored_operation, stored_response, stored_completed_at
  from public.idempotency_keys keys
  where keys.organization_id = current_org_id
    and keys.key = execute_team_command.idempotency_key
  for update;
  if stored_hash <> request_hash or stored_operation <> command_type then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  selected_role := (requested_payload->>'role')::public.member_role;
  if selected_role is null or selected_role = 'owner' then
    raise exception 'La propiedad no se delega mediante invitaciones.';
  end if;
  if command_type = 'invite_member' then
    normalized_email := lower(trim(requested_payload->>'email'));
    if normalized_email !~
      '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'El correo no es válido.';
    end if;
    insert into public.organization_invitations (
      organization_id, email, role, token_hash, invited_by, expires_at
    ) values (
      current_org_id, normalized_email, selected_role,
      encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'),
      current_actor_id, clock_timestamp() + interval '7 days'
    )
    on conflict (organization_id, email) do update set
      role = excluded.role,
      token_hash = excluded.token_hash,
      invited_by = excluded.invited_by,
      expires_at = excluded.expires_at,
      accepted_at = null,
      revoked_at = null
    returning id into entity_id;
    event_type := 'team-member.invited';
  else
    entity_id := (requested_payload->>'memberId')::uuid;
    if entity_id = current_actor_id then
      raise exception 'No puedes cambiar tu propio rol.';
    end if;
    update public.profiles set role = selected_role
    where id = entity_id and organization_id = current_org_id
      and role <> 'owner';
    if not found then raise exception 'El miembro no existe.'; end if;
    event_type := 'team-member.role-changed';
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values (
    current_org_id, current_actor_id, 'team_member', entity_id,
    command_type, jsonb_build_object('role', selected_role)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'team_member', entity_id, event_type, 1,
    jsonb_build_object('role', selected_role)
  );
  response := jsonb_build_object('entityId', entity_id);
  update public.idempotency_keys set
    response_status = 200, response_body = response,
    completed_at = now(), locked_at = null
  where organization_id = current_org_id
    and key = execute_team_command.idempotency_key;
  return response;
end;
$$;

revoke all on function public.execute_team_command(text, jsonb, text)
from public, anon;
grant execute on function public.execute_team_command(text, jsonb, text)
to authenticated;
