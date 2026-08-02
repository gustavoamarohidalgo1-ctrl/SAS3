-- migration-mode: expand
-- description: Ejecuciones de automatización auditables, exclusivas y justas entre organizaciones.

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'completed', 'skipped')),
  requested_batch_size integer not null
    check (requested_batch_size between 1 and 2000),
  tasks_created integer not null default 0,
  messages_queued integer not null default 0,
  actions_skipped integer not null default 0,
  organizations_processed integer not null default 0,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.automation_runs enable row level security;

create or replace function public.run_collection_automation(
  run_at timestamptz default clock_timestamp(),
  batch_size integer default 500
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate record;
  local_date date;
  local_time time;
  available_at_value timestamptz;
  task_count integer := 0;
  message_count integer := 0;
  skipped_count integer := 0;
  organization_count integer := 0;
  processed_organizations uuid[] := array[]::uuid[];
  run_id uuid;
begin
  if batch_size not between 1 and 2000 then
    raise exception 'El lote debe contener entre 1 y 2000 acciones.';
  end if;

  if not pg_try_advisory_xact_lock(hashtext('collection-automation-v1')) then
    insert into public.automation_runs (
      status, requested_batch_size, completed_at, metadata
    ) values (
      'skipped', batch_size, clock_timestamp(),
      jsonb_build_object('reason', 'already_running')
    ) returning id into run_id;
    return jsonb_build_object(
      'runId', run_id, 'alreadyRunning', true,
      'tasksCreated', 0, 'messagesQueued', 0, 'skipped', 0
    );
  end if;

  insert into public.automation_runs (requested_batch_size)
  values (batch_size) returning id into run_id;

  for candidate in
    with eligible as (
      select
        rule.id as rule_id, rule.organization_id, rule.name, rule.channel,
        rule.template_name, rule.require_human_approval, rule.offset_days,
        invoice.id as invoice_id, invoice.client_id, invoice.due_at,
        organization.timezone, organization.quiet_hours_start,
        organization.quiet_hours_end, client.do_not_contact,
        client.whatsapp_opt_in_at,
        row_number() over (
          partition by rule.organization_id
          order by invoice.due_at, invoice.id, rule.offset_days, rule.id
        ) as organization_position
      from public.collection_rules rule
      join public.organizations organization
        on organization.id = rule.organization_id
      join public.invoices invoice
        on invoice.organization_id = rule.organization_id
       and invoice.status in ('pending', 'promised')
       and invoice.deleted_at is null
      join public.clients client
        on client.id = invoice.client_id and client.deleted_at is null
      where rule.active
        and invoice.due_at + rule.offset_days =
          (run_at at time zone organization.timezone)::date
        and not exists (
          select 1 from public.collection_tasks existing_task
          where existing_task.organization_id = rule.organization_id
            and existing_task.rule_id = rule.id
            and existing_task.invoice_id = invoice.id
            and existing_task.scheduled_for =
              (run_at at time zone organization.timezone)::date
        )
        and not exists (
          select 1 from public.message_events existing_message
          where existing_message.organization_id = rule.organization_id
            and existing_message.idempotency_key = concat(
              'automation:', rule.id, ':', invoice.id, ':',
              (run_at at time zone organization.timezone)::date
            )
        )
        and not exists (
          select 1 from public.invoice_disputes dispute
          where dispute.organization_id = invoice.organization_id
            and dispute.invoice_id = invoice.id
            and dispute.status <> 'resolved'
        )
    )
    select * from eligible
    order by organization_position, organization_id, due_at, invoice_id
    limit batch_size
  loop
    if not candidate.organization_id = any(processed_organizations) then
      processed_organizations :=
        array_append(processed_organizations, candidate.organization_id);
    end if;
    local_date := (run_at at time zone candidate.timezone)::date;
    local_time := (run_at at time zone candidate.timezone)::time;
    available_at_value := run_at;
    if candidate.quiet_hours_start > candidate.quiet_hours_end
       and (
         local_time >= candidate.quiet_hours_start
         or local_time < candidate.quiet_hours_end
       ) then
      available_at_value := (
        local_date +
        case when local_time >= candidate.quiet_hours_start then 1 else 0 end +
        candidate.quiet_hours_end
      ) at time zone candidate.timezone;
    end if;

    if candidate.channel in ('task', 'email')
       or candidate.require_human_approval then
      insert into public.collection_tasks (
        organization_id, invoice_id, rule_id, title, priority, due_at,
        scheduled_for
      ) values (
        candidate.organization_id, candidate.invoice_id, candidate.rule_id,
        candidate.name,
        case when candidate.offset_days > 30 then 'high' else 'medium' end,
        available_at_value, local_date
      ) on conflict do nothing;
      if found then task_count := task_count + 1;
      else skipped_count := skipped_count + 1;
      end if;
    elsif candidate.channel = 'whatsapp'
          and not candidate.do_not_contact
          and candidate.whatsapp_opt_in_at is not null
          and nullif(trim(candidate.template_name), '') is not null then
      insert into public.message_events (
        organization_id, client_id, invoice_id, direction, channel,
        idempotency_key, request_hash, template_name, status, available_at
      ) values (
        candidate.organization_id, candidate.client_id, candidate.invoice_id,
        'outbound', 'whatsapp',
        concat('automation:', candidate.rule_id, ':',
               candidate.invoice_id, ':', local_date),
        encode(digest(concat_ws('|', candidate.rule_id, candidate.invoice_id,
          local_date), 'sha256'), 'hex'),
        candidate.template_name, 'queued', available_at_value
      ) on conflict on constraint
        message_events_organization_idempotency_unique do nothing;
      if found then message_count := message_count + 1;
      else skipped_count := skipped_count + 1;
      end if;
    else
      -- Una automatización sin consentimiento o plantilla no queda
      -- reintentándose para siempre: se deriva a revisión humana.
      insert into public.collection_tasks (
        organization_id, invoice_id, rule_id, title, priority, due_at,
        scheduled_for
      ) values (
        candidate.organization_id, candidate.invoice_id, candidate.rule_id,
        candidate.name || ' — revisión manual',
        'medium', available_at_value, local_date
      ) on conflict do nothing;
      if found then task_count := task_count + 1;
      else skipped_count := skipped_count + 1;
      end if;
    end if;
  end loop;

  organization_count := cardinality(processed_organizations);

  update public.automation_runs set
    completed_at = clock_timestamp(), status = 'completed',
    tasks_created = task_count, messages_queued = message_count,
    actions_skipped = skipped_count,
    organizations_processed = organization_count
  where id = run_id;

  return jsonb_build_object(
    'runId', run_id, 'alreadyRunning', false,
    'tasksCreated', task_count, 'messagesQueued', message_count,
    'skipped', skipped_count, 'organizationsProcessed', organization_count,
    'processedAt', run_at
  );
end;
$$;

revoke all on table public.automation_runs from anon, authenticated;
revoke all on function public.run_collection_automation(timestamptz, integer)
from public, anon, authenticated;
grant execute on function public.run_collection_automation(timestamptz, integer)
to service_role;
