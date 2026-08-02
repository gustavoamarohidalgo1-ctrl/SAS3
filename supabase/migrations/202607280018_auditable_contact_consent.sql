-- migration-mode: expand

create table if not exists public.contact_consent_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  channel text not null check (channel in ('whatsapp')),
  granted boolean not null,
  source text not null check (
    source in ('web_form', 'written', 'verbal_recorded', 'imported')
  ),
  evidence_ref text not null check (length(trim(evidence_ref)) between 3 and 500),
  command_id text not null,
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default clock_timestamp(),
  unique (organization_id, command_id)
);

create index if not exists contact_consent_events_client_timeline_idx
  on public.contact_consent_events
    (organization_id, client_id, recorded_at desc);

alter table public.contact_consent_events enable row level security;
drop policy if exists "members read contact consent events"
  on public.contact_consent_events;
create policy "members read contact consent events"
on public.contact_consent_events for select
to authenticated
using (organization_id = public.current_organization_id());

revoke all on public.contact_consent_events from public, anon;
revoke insert, update, delete on public.contact_consent_events
  from authenticated;
grant select on public.contact_consent_events to authenticated;

create or replace function public.record_whatsapp_consent(
  requested_client_id uuid,
  granted boolean,
  consent_source text,
  evidence_ref text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchors:
-- 'client.whatsapp_consent_granted', 1,
-- 'client.whatsapp_consent_revoked', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  existing_event public.contact_consent_events%rowtype;
  created_event public.contact_consent_events%rowtype;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin') then
    raise exception using errcode = 'CCFOR',
      message = 'Solo administradores pueden registrar consentimiento.';
  end if;
  if consent_source not in (
    'web_form', 'written', 'verbal_recorded', 'imported'
  ) or length(trim(coalesce(evidence_ref, ''))) not between 3 and 500
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCVAL',
      message = 'La fuente, evidencia o clave idempotente no es válida.';
  end if;
  if not exists (
    select 1 from public.clients client
    where client.id = requested_client_id
      and client.organization_id = current_org_id
      and client.deleted_at is null
  ) then
    raise exception using errcode = 'CCNFD',
      message = 'El cliente no existe.';
  end if;

  select * into existing_event
  from public.contact_consent_events event
  where event.organization_id = current_org_id
    and event.command_id = idempotency_key;
  if found then
    if existing_event.client_id <> requested_client_id
      or existing_event.granted <> granted
      or existing_event.source <> consent_source
      or existing_event.evidence_ref <> trim(evidence_ref) then
      raise exception using errcode = 'CCIDM',
        message = 'La clave idempotente fue usada con otra solicitud.';
    end if;
    return jsonb_build_object(
      'eventId', existing_event.id,
      'recordedAt', existing_event.recorded_at
    );
  end if;

  insert into public.contact_consent_events (
    organization_id, client_id, channel, granted, source, evidence_ref,
    command_id, recorded_by
  ) values (
    current_org_id, requested_client_id, 'whatsapp', granted,
    consent_source, trim(evidence_ref), idempotency_key, current_actor_id
  )
  on conflict (organization_id, command_id) do nothing
  returning * into created_event;
  if created_event.id is null then
    select * into existing_event
    from public.contact_consent_events event
    where event.organization_id = current_org_id
      and event.command_id = idempotency_key;
    if existing_event.client_id <> requested_client_id
      or existing_event.granted <> granted
      or existing_event.source <> consent_source
      or existing_event.evidence_ref <> trim(evidence_ref) then
      raise exception using errcode = 'CCIDM',
        message = 'La clave idempotente fue usada con otra solicitud.';
    end if;
    return jsonb_build_object(
      'eventId', existing_event.id,
      'recordedAt', existing_event.recorded_at
    );
  end if;

  update public.clients
  set whatsapp_opt_in_at = case
        when granted then created_event.recorded_at else null
      end,
      updated_at = clock_timestamp()
  where id = requested_client_id and organization_id = current_org_id;

  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'client', requested_client_id,
    case when granted then 'whatsapp_consent_granted'
      else 'whatsapp_consent_revoked' end,
    jsonb_build_object(
      'source', consent_source,
      'evidenceRef', trim(evidence_ref),
      'consentEventId', created_event.id
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'client', requested_client_id,
    case when granted then 'client.whatsapp_consent_granted'
      else 'client.whatsapp_consent_revoked' end,
    1, jsonb_build_object(
      'clientId', requested_client_id,
      'consentEventId', created_event.id
    )
  );
  return jsonb_build_object(
    'eventId', created_event.id,
    'recordedAt', created_event.recorded_at
  );
end;
$$;

revoke all on function public.record_whatsapp_consent(
  uuid, boolean, text, text, text
) from public, anon;
grant execute on function public.record_whatsapp_consent(
  uuid, boolean, text, text, text
) to authenticated;
