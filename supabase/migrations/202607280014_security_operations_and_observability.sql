-- migration-mode: expand
-- description: Cierra MFA, privacidad, reversos, retención, automatización, Realtime y Web Vitals.

-- Las tablas incorporadas después de la migración original de MFA también
-- deben quedar protegidas. La aceptación de una invitación no modifica esta
-- tabla y continúa disponible para una sesión nueva en AAL1.
create trigger organization_invitations_require_administrator_mfa
before insert or update or delete on public.organization_invitations
for each row execute function private.enforce_administrator_mfa();

create trigger privacy_requests_require_administrator_mfa
before insert or update or delete on public.privacy_requests
for each row execute function private.enforce_administrator_mfa();

create trigger privacy_incidents_require_administrator_mfa
before insert or update or delete on public.privacy_incidents
for each row execute function private.enforce_administrator_mfa();

create trigger message_templates_require_administrator_mfa
before insert or update or delete on public.message_templates
for each row execute function private.enforce_administrator_mfa();

alter table public.automation_runs
  drop constraint automation_runs_status_check,
  add constraint automation_runs_status_check
    check (status in ('running', 'completed', 'skipped', 'failed')),
  add column if not exists failure_code text;

alter table public.privacy_incidents
  add column if not exists incident_nature text,
  add column if not exists affected_data_types text[],
  add column if not exists likely_consequences text,
  add column if not exists mitigation_measures text,
  add column if not exists response_contact text,
  add column if not exists reported_to_cnsd_at timestamptz,
  add column if not exists notification_decision_note text;

create or replace function private.require_administrator_aal2()
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if auth.uid() is null
     or public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden realizar esta operación.'
      using errcode = '42501';
  end if;
  if private.current_authentication_assurance_level()
     is distinct from 'aal2' then
    raise exception 'Esta operación administrativa requiere MFA.'
      using errcode = '42501',
            hint = 'Verifica un código TOTP para elevar la sesión a AAL2.';
  end if;
end;
$$;

revoke all on function private.require_administrator_aal2()
from public, anon, authenticated;

create or replace function public.privacy_work_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  current_org_id uuid := public.current_organization_id();
begin
  perform private.require_administrator_aal2();
  return jsonb_build_object(
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', request.id,
        'type', request.request_type,
        'status', request.status,
        'dueAt', request.due_at,
        'createdAt', request.created_at,
        'clientId', request.subject_client_id,
        'clientName', client.legal_name,
        'identityVerifiedAt', request.identity_verified_at,
        'responseNote', request.response_note,
        'rejectionReason', request.rejection_reason,
        'resolutionArtifactPath', request.resolution_artifact_path
      ) order by request.due_at)
      from public.privacy_requests request
      left join public.clients client
        on client.id = request.subject_client_id
       and client.organization_id = request.organization_id
      where request.organization_id = current_org_id
        and request.status in ('open', 'reviewing')
    ), '[]'::jsonb),
    'incidents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', incident.id,
        'summary', incident.summary,
        'status', incident.status,
        'detectedAt', incident.detected_at,
        'notificationDueAt', incident.notification_due_at,
        'affectedSubjects', incident.affected_subjects,
        'incidentNature', incident.incident_nature,
        'affectedDataTypes', incident.affected_data_types,
        'likelyConsequences', incident.likely_consequences,
        'mitigationMeasures', incident.mitigation_measures,
        'responseContact', incident.response_contact,
        'reportedToAnpdAt', incident.reported_to_anpd_at,
        'reportedToCnsdAt', incident.reported_to_cnsd_at,
        'notifiedSubjectsAt', incident.notified_subjects_at
      ) order by incident.notification_due_at)
      from public.privacy_incidents incident
      where incident.organization_id = current_org_id
        and incident.status <> 'closed'
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.update_privacy_request(
  request_id uuid,
  requested_action text,
  action_note text default null,
  artifact_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected_request public.privacy_requests%rowtype;
begin
  perform private.require_administrator_aal2();
  select * into selected_request
  from public.privacy_requests request
  where request.id = request_id and request.organization_id = current_org_id
  for update;
  if not found then raise exception 'La solicitud no existe.'; end if;
  if selected_request.status in ('completed', 'rejected') then
    raise exception 'La solicitud ya fue cerrada.';
  end if;

  case requested_action
    when 'verify_identity' then
      update public.privacy_requests
      set identity_verified_at = clock_timestamp(), updated_at = clock_timestamp()
      where id = request_id;
    when 'start_review' then
      update public.privacy_requests
      set status = 'reviewing', assigned_to = current_actor_id,
          updated_at = clock_timestamp()
      where id = request_id;
    when 'complete' then
      if selected_request.identity_verified_at is null then
        raise exception 'Verifica la identidad antes de entregar información.';
      end if;
      if length(trim(coalesce(action_note, ''))) < 10 then
        raise exception 'Registra una respuesta de al menos 10 caracteres.';
      end if;
      update public.privacy_requests
      set status = 'completed', response_note = trim(action_note),
          resolution_artifact_path = nullif(trim(artifact_path), ''),
          completed_at = clock_timestamp(), updated_at = clock_timestamp()
      where id = request_id;
    when 'reject' then
      if length(trim(coalesce(action_note, ''))) < 10 then
        raise exception 'Registra el sustento del rechazo.';
      end if;
      update public.privacy_requests
      set status = 'rejected', rejection_reason = trim(action_note),
          completed_at = clock_timestamp(), updated_at = clock_timestamp()
      where id = request_id;
    when 'extend' then
      if selected_request.extended_at is not null then
        raise exception 'El plazo ya fue ampliado.';
      end if;
      update public.privacy_requests
      set due_at = public.add_business_days(due_at, 5),
          extended_at = clock_timestamp(), updated_at = clock_timestamp()
      where id = request_id;
    else
      raise exception 'La acción de privacidad no existe.';
  end case;

  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'privacy_request', request_id,
    requested_action,
    jsonb_build_object('note', nullif(trim(action_note), ''))
  );
  return jsonb_build_object('requestId', request_id, 'action', requested_action);
end;
$$;

create or replace function public.update_privacy_incident(
  incident_id uuid,
  requested_action text,
  details jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected_incident public.privacy_incidents%rowtype;
begin
  perform private.require_administrator_aal2();
  select * into selected_incident
  from public.privacy_incidents incident
  where incident.id = incident_id
    and incident.organization_id = current_org_id
  for update;
  if not found then raise exception 'El incidente no existe.'; end if;
  if selected_incident.status = 'closed' then
    raise exception 'El incidente ya fue cerrado.';
  end if;

  case requested_action
    when 'contain' then
      if length(trim(coalesce(details->>'note', ''))) < 10 then
        raise exception 'Describe las medidas de contención.';
      end if;
      update public.privacy_incidents
      set status = 'contained', containment_note = trim(details->>'note'),
          mitigation_measures = coalesce(
            nullif(trim(details->>'measures'), ''), mitigation_measures
          ), updated_at = clock_timestamp()
      where id = incident_id;
    when 'report' then
      if length(trim(coalesce(details->>'nature', ''))) < 10
         or length(trim(coalesce(details->>'consequences', ''))) < 10
         or length(trim(coalesce(details->>'measures', ''))) < 10
         or length(trim(coalesce(details->>'contact', ''))) < 5
         or jsonb_typeof(details->'dataTypes') <> 'array' then
        raise exception 'Completa naturaleza, datos, consecuencias, medidas y contacto.';
      end if;
      update public.privacy_incidents
      set status = 'reported',
          incident_nature = trim(details->>'nature'),
          affected_data_types = array(
            select jsonb_array_elements_text(details->'dataTypes')
          ),
          affected_subjects = nullif(details->>'affectedSubjects', '')::integer,
          likely_consequences = trim(details->>'consequences'),
          mitigation_measures = trim(details->>'measures'),
          response_contact = trim(details->>'contact'),
          reported_to_anpd_at = clock_timestamp(),
          reported_to_cnsd_at = case
            when coalesce((details->>'digital')::boolean, false)
              then clock_timestamp()
            else reported_to_cnsd_at
          end,
          updated_at = clock_timestamp()
      where id = incident_id;
    when 'notify_subjects' then
      if length(trim(coalesce(details->>'note', ''))) < 10 then
        raise exception 'Registra el alcance de la comunicación.';
      end if;
      update public.privacy_incidents
      set notified_subjects_at = clock_timestamp(),
          notification_decision_note = trim(details->>'note'),
          updated_at = clock_timestamp()
      where id = incident_id;
    when 'close' then
      if selected_incident.containment_note is null then
        raise exception 'Contén el incidente antes de cerrarlo.';
      end if;
      if selected_incident.reported_to_anpd_at is null
         and length(trim(coalesce(details->>'note', ''))) < 10 then
        raise exception 'Registra la decisión de no notificar.';
      end if;
      update public.privacy_incidents
      set status = 'closed',
          notification_decision_note = coalesce(
            nullif(trim(details->>'note'), ''), notification_decision_note
          ), updated_at = clock_timestamp()
      where id = incident_id;
    else
      raise exception 'La acción del incidente no existe.';
  end case;

  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'privacy_incident', incident_id,
    requested_action, jsonb_build_object('deadline',
      selected_incident.notification_due_at)
  );
  return jsonb_build_object('incidentId', incident_id, 'action', requested_action);
end;
$$;

revoke all on function public.privacy_work_queue() from public, anon;
grant execute on function public.privacy_work_queue() to authenticated;
revoke all on function public.update_privacy_request(uuid, text, text, text)
from public, anon;
grant execute on function public.update_privacy_request(uuid, text, text, text)
to authenticated;
revoke all on function public.update_privacy_incident(uuid, text, jsonb)
from public, anon;
grant execute on function public.update_privacy_incident(uuid, text, jsonb)
to authenticated;

-- Reversos contables: nunca se edita ni elimina el pago original.
create table public.payment_reversals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  payment_id uuid not null,
  invoice_id uuid not null,
  currency text not null,
  amount numeric(18, 4) not null check (amount > 0),
  reason text not null check (length(trim(reason)) between 10 and 500),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, payment_id),
  foreign key (payment_id, organization_id, currency)
    references public.payments(id, organization_id, currency) on delete restrict,
  foreign key (invoice_id, organization_id, currency)
    references public.invoices(id, organization_id, currency) on delete restrict
);

alter table public.payment_reversals enable row level security;
create policy "members read payment reversals"
on public.payment_reversals for select
using (organization_id = public.current_organization_id());

create trigger payment_reversals_require_administrator_mfa
before insert or update or delete on public.payment_reversals
for each row execute function private.enforce_administrator_mfa();

create or replace function private.prevent_payment_reversal_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Los reversos son inmutables; crea un asiento compensatorio.';
end;
$$;

create trigger payment_reversals_are_immutable
before update or delete on public.payment_reversals
for each row execute function private.prevent_payment_reversal_mutation();

create or replace function public.reverse_payment(
  payment_id uuid,
  reason text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
-- Event contract anchor:
-- 'payment.reversed', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected_payment public.payments%rowtype;
  selected_invoice public.invoices%rowtype;
  reversal_id uuid;
begin
  perform private.require_administrator_aal2();
  if length(trim(coalesce(reason, ''))) < 10 then
    raise exception 'El motivo debe tener al menos 10 caracteres.';
  end if;
  if length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  select * into selected_payment from public.payments payment
  where payment.id = payment_id and payment.organization_id = current_org_id
  for update;
  if not found then raise exception 'El pago no existe.'; end if;
  select * into selected_invoice from public.invoices invoice
  where invoice.id = selected_payment.invoice_id
    and invoice.organization_id = current_org_id for update;

  insert into public.payment_reversals (
    organization_id, payment_id, invoice_id, currency, amount,
    reason, created_by
  ) values (
    current_org_id, selected_payment.id, selected_payment.invoice_id,
    selected_payment.currency, selected_payment.amount, trim(reason),
    current_actor_id
  ) on conflict (organization_id, payment_id) do nothing
  returning id into reversal_id;
  if reversal_id is null then
    select id into reversal_id from public.payment_reversals
    where organization_id = current_org_id
      and payment_reversals.payment_id = reverse_payment.payment_id;
    return jsonb_build_object('reversalId', reversal_id, 'duplicate', true);
  end if;

  update public.invoices
  set outstanding_amount = least(
        original_amount, outstanding_amount + selected_payment.amount
      ),
      status = case
        when outstanding_amount + selected_payment.amount > 0
          then 'pending'::public.invoice_status
        else status
      end,
      updated_at = clock_timestamp()
  where id = selected_payment.invoice_id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'payment_reversal', reversal_id,
    'created', jsonb_build_object(
      'paymentId', selected_payment.id,
      'invoiceId', selected_payment.invoice_id,
      'amount', selected_payment.amount,
      'currency', selected_payment.currency,
      'reason', trim(reason)
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'payment', selected_payment.id, 'payment.reversed', 1,
    jsonb_build_object(
      'reversalId', reversal_id, 'invoiceId', selected_payment.invoice_id,
      'amount', selected_payment.amount, 'currency', selected_payment.currency
    )
  );
  return jsonb_build_object('reversalId', reversal_id, 'duplicate', false);
end;
$$;

revoke all on table public.payment_reversals from anon, authenticated;
grant select on table public.payment_reversals to authenticated;
revoke all on function public.reverse_payment(uuid, text, text)
from public, anon;
grant execute on function public.reverse_payment(uuid, text, text)
to authenticated;
revoke all on function private.prevent_payment_reversal_mutation()
from public, anon, authenticated;

-- Agregación PII-free por hora y bucket, suficiente para calcular p75 sin
-- conservar trazas individuales.
create table private.web_vital_hourly_buckets (
  hour_started_at timestamptz not null,
  deployment_region text not null,
  release_id text not null,
  capability text not null,
  metric_name text not null check (metric_name in ('CLS', 'INP', 'LCP')),
  value_bucket numeric not null,
  sample_count bigint not null default 0 check (sample_count >= 0),
  primary key (
    hour_started_at, deployment_region, release_id, capability,
    metric_name, value_bucket
  )
);

create or replace function public.record_web_vital(
  deployment_region text,
  release_id text,
  capability text,
  metric_name text,
  metric_value numeric
)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  value_bucket numeric;
begin
  if auth.uid() is null then raise exception 'Sesión requerida.'; end if;
  if metric_name not in ('CLS', 'INP', 'LCP')
     or metric_value < 0 or metric_value > 120000
     or capability !~ '^[a-z][a-z0-9-]{1,39}$'
     or release_id !~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}$'
     or deployment_region !~ '^[a-z0-9][a-z0-9._-]{2,63}$' then
    raise exception 'Métrica no válida.';
  end if;
  value_bucket := case when metric_name = 'CLS'
    then floor(metric_value * 100) / 100
    else floor(metric_value / 100) * 100 end;
  insert into private.web_vital_hourly_buckets (
    hour_started_at, deployment_region, release_id, capability,
    metric_name, value_bucket, sample_count
  ) values (
    date_trunc('hour', clock_timestamp()), deployment_region, release_id,
    capability, metric_name, value_bucket, 1
  ) on conflict (
    hour_started_at, deployment_region, release_id, capability,
    metric_name, value_bucket
  ) do update set sample_count =
    private.web_vital_hourly_buckets.sample_count + 1;
end;
$$;

create or replace function public.web_vital_health(
  since_at timestamptz default clock_timestamp() - interval '24 hours'
)
returns jsonb
language sql
stable
security definer
set search_path = public, private
as $$
  with ranked as (
    select bucket.*,
      sum(sample_count) over (
        partition by deployment_region, release_id, capability, metric_name
        order by value_bucket
      ) as cumulative_count,
      sum(sample_count) over (
        partition by deployment_region, release_id, capability, metric_name
      ) as total_count
    from private.web_vital_hourly_buckets bucket
    where hour_started_at >= since_at
  ), percentiles as (
    select deployment_region, release_id, capability, metric_name,
      min(value_bucket) filter (
        where cumulative_count >= ceil(total_count * 0.75)
      ) as p75,
      max(total_count) as samples
    from ranked
    group by deployment_region, release_id, capability, metric_name
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'region', deployment_region, 'releaseId', release_id,
    'capability', capability, 'name', metric_name, 'p75', p75,
    'samples', samples,
    'healthy', case metric_name
      when 'LCP' then p75 <= 2500
      when 'INP' then p75 <= 200
      when 'CLS' then p75 <= 0.1 end
  ) order by release_id, capability, metric_name), '[]'::jsonb)
  from percentiles
$$;

revoke all on table private.web_vital_hourly_buckets from public;
revoke all on function public.record_web_vital(text, text, text, text, numeric)
from public, anon;
grant execute on function public.record_web_vital(
  text, text, text, text, numeric
) to authenticated;
revoke all on function public.web_vital_health(timestamptz)
from public, anon, authenticated;
grant execute on function public.web_vital_health(timestamptz) to service_role;

create or replace function public.purge_operational_ephemera(
  as_of timestamptz default clock_timestamp()
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  rate_limits integer;
  portal_sessions integer;
  idempotency integer;
  automation integer;
  vitals integer;
begin
  delete from public.portal_rate_limits
  where bucket_started_at < as_of - interval '10 minutes';
  get diagnostics rate_limits = row_count;
  delete from public.portal_sessions
  where expires_at < as_of - interval '1 day'
     or revoked_at < as_of - interval '1 day';
  get diagnostics portal_sessions = row_count;
  delete from public.idempotency_keys
  where expires_at < as_of - interval '1 day';
  get diagnostics idempotency = row_count;
  delete from public.automation_runs
  where started_at < as_of - interval '90 days';
  get diagnostics automation = row_count;
  delete from private.web_vital_hourly_buckets
  where hour_started_at < as_of - interval '90 days';
  get diagnostics vitals = row_count;
  return jsonb_build_object(
    'portalRateLimits', rate_limits, 'portalSessions', portal_sessions,
    'idempotencyKeys', idempotency, 'automationRuns', automation,
    'webVitalBuckets', vitals
  );
end;
$$;

revoke all on function public.purge_operational_ephemera(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_operational_ephemera(timestamptz)
to service_role;

-- Broadcast privado por organización. Se instala únicamente cuando la
-- extensión Realtime está presente (los tests PostgreSQL puros no la cargan).
do $migration$
begin
  if to_regprocedure(
    'realtime.broadcast_changes(text,text,text,text,text,record,record)'
  ) is not null then
    execute $sql$
      create or replace function private.broadcast_workspace_change()
      returns trigger
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        organization_id uuid := coalesce(new.organization_id, old.organization_id);
      begin
        perform realtime.broadcast_changes(
          'organization:' || organization_id::text,
          tg_op, tg_op, tg_table_name, tg_table_schema, new, old
        );
        return null;
      end
      $body$
    $sql$;
    execute $sql$
      create policy "members receive organization broadcasts"
      on realtime.messages for select to authenticated
      using (
        exists (
          select 1 from public.profiles profile
          where profile.id = auth.uid()
            and realtime.topic() =
              'organization:' || profile.organization_id::text
        )
      )
    $sql$;
  end if;
end
$migration$;

do $migration$
declare
  selected_table text;
begin
  if to_regprocedure('private.broadcast_workspace_change()') is null then
    return;
  end if;
  foreach selected_table in array array[
    'clients', 'invoices', 'payments', 'payment_promises',
    'credit_evaluations', 'collection_tasks', 'invoice_disputes',
    'collection_rules', 'message_events', 'profiles',
    'organization_invitations', 'privacy_requests', 'privacy_incidents',
    'payment_reversals', 'message_templates'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
       for each row execute function private.broadcast_workspace_change()',
      selected_table || '_broadcast_workspace_change', selected_table
    );
  end loop;
end
$migration$;
