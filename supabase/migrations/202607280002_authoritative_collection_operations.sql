-- migration-mode: expand
-- description: Tareas, disputas y estrategias autoritativas e idempotentes.

create or replace function public.execute_operational_command(
  command_type text,
  requested_payload jsonb,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchors emitted below through event_type:
-- 'collection-task.completed', 1,
-- 'invoice-dispute.created', 1,
-- 'invoice-dispute.status-changed', 1,
-- 'collection-rule.saved', 1,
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
  invoice_id_value uuid;
  event_type text;
  event_payload jsonb := '{}'::jsonb;
  audit_action text;
  response jsonb;
  resolved_status text;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if current_role not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede administrar la operación de cobranza.';
  end if;
  if command_type not in (
    'complete_collection_task',
    'create_invoice_dispute',
    'update_invoice_dispute',
    'save_collection_rule'
  ) then
    raise exception 'El comando operativo no existe.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if requested_payload is null
     or jsonb_typeof(requested_payload) <> 'object' then
    raise exception 'El payload operativo no es válido.';
  end if;
  if command_type = 'save_collection_rule'
     and current_role not in ('owner', 'admin') then
    raise exception 'El rol no puede publicar estrategias.';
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

  select keys.request_hash, keys.operation, keys.response_body, keys.completed_at
  into stored_hash, stored_operation, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = execute_operational_command.idempotency_key
  for update;
  if stored_hash <> request_hash or stored_operation <> command_type then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  if command_type = 'complete_collection_task' then
    if requested_payload->>'taskId' is null
       or length(coalesce(requested_payload->>'outcome', '')) > 500 then
      raise exception 'La finalización de la tarea no es válida.';
    end if;
    update public.collection_tasks
    set completed_at = clock_timestamp(),
        outcome = nullif(trim(requested_payload->>'outcome'), '')
    where id = (requested_payload->>'taskId')::uuid
      and organization_id = current_org_id
      and completed_at is null
    returning id, invoice_id into entity_id, invoice_id_value;
    if entity_id is null then
      raise exception 'La tarea no existe o ya fue completada.';
    end if;
    event_type := 'collection-task.completed';
    event_payload := jsonb_build_object('invoiceId', invoice_id_value);
    audit_action := 'completed';

  elsif command_type = 'create_invoice_dispute' then
    if length(trim(coalesce(requested_payload->>'reason', ''))) not between 3 and 500
       or requested_payload->>'invoiceId' is null then
      raise exception 'La disputa contiene datos inválidos.';
    end if;
    invoice_id_value := (requested_payload->>'invoiceId')::uuid;
    if not exists (
      select 1 from public.invoices
      where id = invoice_id_value
        and organization_id = current_org_id
        and deleted_at is null
    ) then
      raise exception 'La factura no pertenece a la organización.';
    end if;
    if exists (
      select 1 from public.invoice_disputes
      where invoice_id = invoice_id_value
        and organization_id = current_org_id
        and status <> 'resolved'
    ) then
      raise exception 'La factura ya tiene una disputa activa.';
    end if;
    insert into public.invoice_disputes
      (organization_id, invoice_id, reason, category, disputed_amount,
       due_at, assigned_to)
    values
      (current_org_id, invoice_id_value,
       trim(requested_payload->>'reason'),
       coalesce(requested_payload->>'category', 'other'),
       nullif(requested_payload->>'disputedAmount', '')::numeric,
       nullif(requested_payload->>'dueAt', '')::timestamptz,
       current_actor_id)
    returning id into entity_id;
    event_type := 'invoice-dispute.created';
    event_payload := jsonb_build_object('invoiceId', invoice_id_value);
    audit_action := 'created';

  elsif command_type = 'update_invoice_dispute' then
    resolved_status := requested_payload->>'status';
    if resolved_status not in ('open', 'resolving', 'resolved')
       or requested_payload->>'disputeId' is null then
      raise exception 'El estado de la disputa no es válido.';
    end if;
    if resolved_status = 'resolved'
       and length(trim(coalesce(requested_payload->>'resolution', '')))
         not between 3 and 500 then
      raise exception 'La resolución debe explicar el cierre.';
    end if;
    update public.invoice_disputes
    set status = resolved_status,
        resolution = case
          when resolved_status = 'resolved'
            then nullif(trim(requested_payload->>'resolution'), '')
          else resolution
        end,
        updated_at = clock_timestamp(),
        resolved_at = case
          when resolved_status = 'resolved' then clock_timestamp()
          else null
        end
    where id = (requested_payload->>'disputeId')::uuid
      and organization_id = current_org_id
    returning id, invoice_id into entity_id, invoice_id_value;
    if entity_id is null then
      raise exception 'La disputa no pertenece a la organización.';
    end if;
    event_type := 'invoice-dispute.status-changed';
    event_payload := jsonb_build_object(
      'invoiceId', invoice_id_value,
      'status', resolved_status
    );
    audit_action := 'status_changed';

  else
    if length(trim(coalesce(requested_payload->>'name', ''))) not between 3 and 100
       or (requested_payload->>'offsetDays')::integer not between -365 and 365
       or requested_payload->>'channel' not in ('whatsapp', 'email', 'task')
       or jsonb_typeof(requested_payload->'active') <> 'boolean'
       or jsonb_typeof(requested_payload->'requireHumanApproval') <> 'boolean'
    then
      raise exception 'La estrategia contiene datos inválidos.';
    end if;
    entity_id := nullif(requested_payload->>'ruleId', '')::uuid;
    if entity_id is null then
      insert into public.collection_rules
        (organization_id, name, offset_days, channel, template_name, active,
         require_human_approval)
      values
        (current_org_id, trim(requested_payload->>'name'),
         (requested_payload->>'offsetDays')::integer,
         requested_payload->>'channel',
         nullif(trim(requested_payload->>'templateName'), ''),
         (requested_payload->>'active')::boolean,
         (requested_payload->>'requireHumanApproval')::boolean)
      returning id into entity_id;
    else
      update public.collection_rules
      set name = trim(requested_payload->>'name'),
          offset_days = (requested_payload->>'offsetDays')::integer,
          channel = requested_payload->>'channel',
          template_name =
            nullif(trim(requested_payload->>'templateName'), ''),
          active = (requested_payload->>'active')::boolean,
          require_human_approval =
            (requested_payload->>'requireHumanApproval')::boolean,
          updated_at = clock_timestamp(),
          version = version + 1
      where id = entity_id and organization_id = current_org_id;
      if not found then
        raise exception 'La estrategia no pertenece a la organización.';
      end if;
    end if;
    event_type := 'collection-rule.saved';
    event_payload := jsonb_build_object(
      'offsetDays', (requested_payload->>'offsetDays')::integer,
      'channel', requested_payload->>'channel',
      'active', (requested_payload->>'active')::boolean
    );
    audit_action := 'saved';
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id,
     split_part(command_type, '_', 2), entity_id, audit_action, event_payload);
  insert into public.outbox_events
    (organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (current_org_id, split_part(event_type, '.', 1), entity_id, event_type, 1,
     event_payload);

  response := jsonb_build_object(
    'entityId', entity_id,
    'commandType', command_type
  );
  update public.idempotency_keys
  set response_status = 200, response_body = response,
      completed_at = now(), locked_at = null
  where organization_id = current_org_id
    and key = execute_operational_command.idempotency_key;
  return response;
end;
$$;

revoke all on function public.execute_operational_command(text, jsonb, text)
from public, anon;
grant execute on function public.execute_operational_command(text, jsonb, text)
to authenticated;

drop policy if exists "members manage own collection rules"
on public.collection_rules;
create policy "members read own collection rules"
on public.collection_rules for select
using (organization_id = public.current_organization_id());

drop policy if exists "members manage own tasks"
on public.collection_tasks;
create policy "members read own tasks"
on public.collection_tasks for select
using (organization_id = public.current_organization_id());

drop policy if exists "members manage own disputes"
on public.invoice_disputes;
create policy "members read own disputes"
on public.invoice_disputes for select
using (organization_id = public.current_organization_id());
