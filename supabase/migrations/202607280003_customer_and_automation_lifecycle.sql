-- migration-mode: expand
-- description: Ciclo de clientes y ejecución programada de cobranza.

alter table public.collection_rules
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists version integer not null default 1
    check (version > 0);

alter table public.collection_tasks
  add column if not exists rule_id uuid
    references public.collection_rules(id) on delete set null,
  add column if not exists scheduled_for date,
  add column if not exists cancelled_at timestamptz;

create unique index if not exists collection_tasks_automation_unique
on public.collection_tasks
  (organization_id, rule_id, invoice_id, scheduled_for)
where rule_id is not null and invoice_id is not null;

alter table public.invoice_disputes
  add column if not exists category text not null default 'other'
    check (category in ('amount', 'delivery', 'document', 'tax', 'other')),
  add column if not exists disputed_amount numeric(18, 4),
  add column if not exists due_at timestamptz,
  add column if not exists resolution text,
  add column if not exists updated_at timestamptz not null default now(),
  add constraint invoice_disputes_disputed_amount_positive
    check (disputed_amount is null or disputed_amount > 0);

create or replace function public.execute_client_command(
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
-- 'client.saved', 1,
-- 'client.archived', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  current_role public.member_role := public.current_member_role();
  request_hash text;
  stored_hash text;
  stored_operation text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  entity_id uuid;
  response jsonb;
  event_type text;
  affected integer;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if current_role not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden gestionar clientes.';
  end if;
  if command_type not in ('save_client', 'archive_client') then
    raise exception 'El comando de cliente no existe.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if requested_payload is null
     or jsonb_typeof(requested_payload) <> 'object' then
    raise exception 'El payload del cliente no es válido.';
  end if;

  request_hash := encode(
    digest(concat_ws('|', command_type, requested_payload::text), 'sha256'),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, command_type, request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.request_hash, keys.operation, keys.response_body,
    keys.completed_at
  into stored_hash, stored_operation, stored_response, stored_completed_at
  from public.idempotency_keys keys
  where keys.organization_id = current_org_id
    and keys.key = execute_client_command.idempotency_key
  for update;
  if stored_hash <> request_hash or stored_operation <> command_type then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  if command_type = 'save_client' then
    if length(trim(coalesce(requested_payload->>'name', '')))
         not between 3 and 160
       or coalesce((requested_payload->>'creditLimit')::numeric, -1) < 0
       or requested_payload->>'currency' is null
       or coalesce(requested_payload->>'email', '') !~*
          '^$|^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then
      raise exception 'Los datos del cliente no son válidos.';
    end if;
    entity_id := nullif(requested_payload->>'clientId', '')::uuid;
    if entity_id is null then
      insert into public.clients (
        organization_id, legal_name, tax_id, contact_name, phone, email,
        credit_limit, credit_currency, do_not_contact
      ) values (
        current_org_id, trim(requested_payload->>'name'),
        nullif(trim(requested_payload->>'taxId'), ''),
        nullif(trim(requested_payload->>'contactName'), ''),
        nullif(trim(requested_payload->>'phone'), ''),
        nullif(lower(trim(requested_payload->>'email')), ''),
        (requested_payload->>'creditLimit')::numeric,
        requested_payload->>'currency',
        coalesce((requested_payload->>'doNotContact')::boolean, false)
      ) returning id into entity_id;
    else
      update public.clients set
        legal_name = trim(requested_payload->>'name'),
        tax_id = nullif(trim(requested_payload->>'taxId'), ''),
        contact_name = nullif(trim(requested_payload->>'contactName'), ''),
        phone = nullif(trim(requested_payload->>'phone'), ''),
        email = nullif(lower(trim(requested_payload->>'email')), ''),
        credit_limit = (requested_payload->>'creditLimit')::numeric,
        credit_currency = requested_payload->>'currency',
        do_not_contact =
          coalesce((requested_payload->>'doNotContact')::boolean, false),
        updated_at = clock_timestamp()
      where id = entity_id
        and organization_id = current_org_id
        and deleted_at is null;
      if not found then raise exception 'El cliente no existe.'; end if;
    end if;
    event_type := 'client.saved';
  else
    entity_id := (requested_payload->>'clientId')::uuid;
    if exists (
      select 1 from public.invoices
      where organization_id = current_org_id
        and client_id = entity_id
        and status not in ('paid', 'cancelled')
        and deleted_at is null
    ) then
      raise exception 'El cliente conserva facturas abiertas.';
    end if;
    update public.clients
    set deleted_at = clock_timestamp(), updated_at = clock_timestamp()
    where id = entity_id and organization_id = current_org_id
      and deleted_at is null;
    get diagnostics affected = row_count;
    if affected = 0 then raise exception 'El cliente no existe.'; end if;
    event_type := 'client.archived';
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'client', entity_id,
     split_part(command_type, '_', 1), '{}'::jsonb);
  insert into public.outbox_events
    (organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (current_org_id, 'client', entity_id, event_type, 1,
     jsonb_build_object('clientId', entity_id));
  response := jsonb_build_object('entityId', entity_id);
  update public.idempotency_keys
  set response_status = 200, response_body = response,
      completed_at = now(), locked_at = null
  where organization_id = current_org_id
    and key = execute_client_command.idempotency_key;
  return response;
end;
$$;

revoke all on function public.execute_client_command(text, jsonb, text)
from public, anon;
grant execute on function public.execute_client_command(text, jsonb, text)
to authenticated;

drop policy if exists "authorized members create clients" on public.clients;
drop policy if exists "authorized members update clients" on public.clients;
revoke insert, update on public.clients from authenticated;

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
begin
  if batch_size not between 1 and 2000 then
    raise exception 'El lote debe contener entre 1 y 2000 acciones.';
  end if;
  for candidate in
    select
      rule.id as rule_id, rule.organization_id, rule.name, rule.channel,
      rule.template_name, rule.require_human_approval, rule.offset_days,
      invoice.id as invoice_id, invoice.client_id, invoice.due_at,
      organization.timezone, organization.quiet_hours_start,
      organization.quiet_hours_end, client.do_not_contact,
      client.whatsapp_opt_in_at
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
        select 1 from public.invoice_disputes dispute
        where dispute.organization_id = invoice.organization_id
          and dispute.invoice_id = invoice.id
          and dispute.status <> 'resolved'
      )
    order by invoice.due_at, invoice.id, rule.offset_days
    limit batch_size
  loop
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

    if candidate.channel = 'task'
       or candidate.channel = 'email'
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
      skipped_count := skipped_count + 1;
    end if;
  end loop;
  return jsonb_build_object(
    'tasksCreated', task_count,
    'messagesQueued', message_count,
    'skipped', skipped_count,
    'processedAt', run_at
  );
end;
$$;

revoke all on function public.run_collection_automation(timestamptz, integer)
from public, anon, authenticated;
grant execute on function public.run_collection_automation(timestamptz, integer)
to service_role;

create or replace function public.client_contact_details(client_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if coalesce(cardinality(client_ids), 0) > 100 then
    raise exception 'La consulta supera 100 clientes.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', client.id,
      'email', client.email,
      'doNotContact', client.do_not_contact,
      'whatsappOptInAt', client.whatsapp_opt_in_at
    ))
    from public.clients client
    where client.organization_id = current_org_id
      and client.id = any(client_ids)
      and client.deleted_at is null
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.client_contact_details(uuid[])
from public, anon;
grant execute on function public.client_contact_details(uuid[])
to authenticated;
