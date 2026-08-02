-- migration-mode: expand
-- description: Solicitudes auditables de derechos de privacidad.

create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  requested_by uuid references public.profiles(id) on delete set null,
  request_type text not null
    check (request_type in ('access', 'correction', 'deletion', 'export')),
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'completed', 'rejected')),
  due_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.privacy_requests enable row level security;
create policy "administrators read privacy requests"
on public.privacy_requests for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
);

create or replace function public.create_privacy_request(request_type text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'privacy-request.created', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_id uuid;
  deadline timestamptz := clock_timestamp() + interval '15 days';
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden solicitar esta operación.';
  end if;
  if request_type not in ('access', 'correction', 'deletion', 'export') then
    raise exception 'El tipo de solicitud no es válido.';
  end if;
  if exists (
    select 1 from public.privacy_requests
    where organization_id = current_org_id
      and privacy_requests.request_type =
        create_privacy_request.request_type
      and status in ('open', 'reviewing')
  ) then
    raise exception 'Ya existe una solicitud pendiente del mismo tipo.';
  end if;
  insert into public.privacy_requests (
    organization_id, requested_by, request_type, due_at
  ) values (
    current_org_id, current_actor_id, request_type, deadline
  ) returning id into request_id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'privacy_request', request_id,
    'created', jsonb_build_object('type', request_type, 'dueAt', deadline)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'privacy_request', request_id,
    'privacy-request.created', 1,
    jsonb_build_object('type', request_type, 'dueAt', deadline)
  );
  return jsonb_build_object('requestId', request_id, 'dueAt', deadline);
end;
$$;

revoke all on function public.create_privacy_request(text)
from public, anon;
grant execute on function public.create_privacy_request(text)
to authenticated;
