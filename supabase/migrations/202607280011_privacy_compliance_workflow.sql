-- migration-mode: expand
-- description: Derechos ARCO por titular e incidentes con SLA verificable.

alter table public.privacy_requests
  drop constraint if exists privacy_requests_request_type_check;
alter table public.privacy_requests
  add constraint privacy_requests_request_type_check
    check (request_type in (
      'access', 'correction', 'deletion', 'opposition',
      'portability', 'export'
    )),
  add column if not exists subject_client_id uuid
    references public.clients(id) on delete restrict,
  add column if not exists request_note text,
  add column if not exists assigned_to uuid
    references public.profiles(id) on delete set null,
  add column if not exists identity_verified_at timestamptz,
  add column if not exists response_note text,
  add column if not exists rejection_reason text,
  add column if not exists resolution_artifact_path text,
  add column if not exists extended_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists privacy_requests_org_status_due_idx
on public.privacy_requests (organization_id, status, due_at);

create table if not exists public.privacy_incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  detected_by uuid references public.profiles(id) on delete set null,
  detected_at timestamptz not null,
  notification_due_at timestamptz not null,
  summary text not null check (length(trim(summary)) between 10 and 2000),
  affected_subjects integer check (affected_subjects is null
    or affected_subjects >= 0),
  status text not null default 'investigating'
    check (status in (
      'investigating', 'contained', 'reported', 'closed'
    )),
  reported_to_anpd_at timestamptz,
  notified_subjects_at timestamptz,
  containment_note text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.privacy_incidents enable row level security;
create policy "administrators read privacy incidents"
on public.privacy_incidents for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
);

create or replace function public.add_business_days(
  start_at timestamptz,
  requested_days integer
)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
declare
  result timestamptz := start_at;
  added integer := 0;
begin
  if requested_days < 0 then raise exception 'El plazo no puede ser negativo.'; end if;
  while added < requested_days loop
    result := result + interval '1 day';
    if extract(isodow from result) between 1 and 5 then
      added := added + 1;
    end if;
  end loop;
  return result;
end;
$$;

create or replace function public.create_subject_privacy_request(
  request_type text,
  subject_client_id uuid,
  request_note text,
  idempotency_key text
)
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
  deadline timestamptz;
  request_hash text;
  stored record;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden registrar derechos ARCO.';
  end if;
  if request_type not in (
    'access', 'correction', 'deletion', 'opposition',
    'portability', 'export'
  ) then raise exception 'El tipo de solicitud no es válido.'; end if;
  if length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if subject_client_id is null or not exists (
    select 1 from public.clients
    where id = create_subject_privacy_request.subject_client_id
      and organization_id = current_org_id and deleted_at is null
  ) then raise exception 'El titular no existe.'; end if;
  deadline := public.add_business_days(
    clock_timestamp(), case when request_type = 'access' then 20 else 10 end
  );
  request_hash := encode(digest(concat_ws(
    '|', request_type, subject_client_id, coalesce(request_note, '')
  ), 'sha256'), 'hex');
  insert into public.idempotency_keys (
    organization_id, key, operation, request_hash, locked_at
  ) values (
    current_org_id, idempotency_key, 'create_privacy_request',
    request_hash, clock_timestamp()
  ) on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.* into stored
  from public.idempotency_keys keys
  where keys.organization_id = current_org_id
    and keys.key = create_subject_privacy_request.idempotency_key
  for update;
  if stored.operation <> 'create_privacy_request'
     or stored.request_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored.completed_at is not null then return stored.response_body; end if;
  if exists (
    select 1 from public.privacy_requests privacy_request
    where privacy_request.organization_id = current_org_id
      and privacy_request.subject_client_id =
        create_subject_privacy_request.subject_client_id
      and privacy_request.request_type =
        create_subject_privacy_request.request_type
      and privacy_request.status in ('open', 'reviewing')
  ) then raise exception 'Ya existe una solicitud abierta para el titular.'; end if;
  insert into public.privacy_requests (
    organization_id, requested_by, request_type, subject_client_id,
    request_note, due_at
  ) values (
    current_org_id, current_actor_id, request_type, subject_client_id,
    nullif(trim(request_note), ''), deadline
  ) returning id into request_id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'privacy_request', request_id,
    'created', jsonb_build_object(
      'type', request_type, 'dueAt', deadline,
      'subjectClientId', subject_client_id
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'privacy_request', request_id,
    'privacy-request.created', 1,
    jsonb_build_object(
      'type', request_type, 'dueAt', deadline,
      'subjectClientId', subject_client_id
    )
  );
  response := jsonb_build_object('requestId', request_id, 'dueAt', deadline);
  update public.idempotency_keys set response_status = 201,
    response_body = response, completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id
    and key = create_subject_privacy_request.idempotency_key;
  return response;
end;
$$;

create or replace function public.create_privacy_incident(
  detected_at timestamptz,
  summary text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'privacy-incident.created', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  incident_id uuid;
  deadline timestamptz;
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden registrar incidentes.';
  end if;
  if detected_at > clock_timestamp() + interval '5 minutes'
     or detected_at < clock_timestamp() - interval '30 days' then
    raise exception 'La detección está fuera del rango permitido.';
  end if;
  deadline := detected_at + interval '48 hours';
  insert into public.privacy_incidents (
    organization_id, detected_by, detected_at, notification_due_at, summary
  ) values (
    current_org_id, current_actor_id, detected_at, deadline, trim(summary)
  ) returning id into incident_id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'privacy_incident', incident_id,
    'created', jsonb_build_object('notificationDueAt', deadline)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'privacy_incident', incident_id,
    'privacy-incident.created', 1,
    jsonb_build_object('notificationDueAt', deadline)
  );
  return jsonb_build_object('incidentId', incident_id,
    'notificationDueAt', deadline);
end;
$$;

revoke all on function public.create_subject_privacy_request(
  text, uuid, text, text
) from public, anon;
grant execute on function public.create_subject_privacy_request(
  text, uuid, text, text
) to authenticated;
revoke all on function public.create_privacy_request(text)
from authenticated;
revoke all on function public.create_privacy_incident(timestamptz, text)
from public, anon;
grant execute on function public.create_privacy_incident(timestamptz, text)
to authenticated;
