\set ON_ERROR_STOP on

begin;

insert into auth.users (id)
values ('30000000-0000-0000-0000-000000000001');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('30000000-0000-0000-0000-000000000010',
   'Organización Operativa', 'PE', '20333333333', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role)
values
  ('30000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000010',
   'Cobrador Operativo', 'admin');

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('30000000-0000-0000-0000-000000000100',
   '30000000-0000-0000-0000-000000000010',
   'Cliente Operativo', '20333333334', 5000, 'PEN');

insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values
  ('30000000-0000-0000-0000-000000001000',
   '30000000-0000-0000-0000-000000000010',
   '30000000-0000-0000-0000-000000000100',
   'F300-1', current_date - 40, current_date - 10, 'PEN', 1000, 1000);

insert into public.collection_tasks
  (id, organization_id, invoice_id, title, priority, due_at)
values
  ('30000000-0000-0000-0000-000000002000',
   '30000000-0000-0000-0000-000000000010',
   '30000000-0000-0000-0000-000000001000',
   'Contactar al cliente', 'high', now());

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '30000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

do $$
declare
  first_dispute jsonb;
  repeated_dispute jsonb;
  rule_response jsonb;
  affected_rows integer;
begin
  update public.collection_tasks
  set outcome = 'Escritura directa'
  where id = '30000000-0000-0000-0000-000000002000';
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'RLS permitió completar una tarea fuera del RPC.';
  end if;

  perform public.execute_operational_command(
    'complete_collection_task',
    jsonb_build_object(
      'taskId', '30000000-0000-0000-0000-000000002000',
      'outcome', 'Cliente contactado'
    ),
    'operation-task-command'
  );
  if not exists (
    select 1 from public.collection_tasks
    where id = '30000000-0000-0000-0000-000000002000'
      and completed_at is not null
      and outcome = 'Cliente contactado'
  ) then
    raise exception 'La tarea no se completó autoritativamente.';
  end if;

  first_dispute := public.execute_operational_command(
    'create_invoice_dispute',
    jsonb_build_object(
      'invoiceId', '30000000-0000-0000-0000-000000001000',
      'reason', 'Importe no reconocido'
    ),
    'operation-dispute-command'
  );
  repeated_dispute := public.execute_operational_command(
    'create_invoice_dispute',
    jsonb_build_object(
      'invoiceId', '30000000-0000-0000-0000-000000001000',
      'reason', 'Importe no reconocido'
    ),
    'operation-dispute-command'
  );
  if first_dispute <> repeated_dispute then
    raise exception 'La disputa no conservó idempotencia.';
  end if;

  perform public.execute_operational_command(
    'update_invoice_dispute',
    jsonb_build_object(
      'disputeId', first_dispute->>'entityId',
      'status', 'resolved',
      'resolution', 'Importe validado con el cliente'
    ),
    'operation-dispute-status-command'
  );
  if not exists (
    select 1 from public.invoice_disputes
    where id = (first_dispute->>'entityId')::uuid
      and status = 'resolved'
      and resolved_at is not null
  ) then
    raise exception 'La disputa no registró su resolución.';
  end if;
  update public.invoice_disputes
  set reason = 'Escritura directa'
  where id = (first_dispute->>'entityId')::uuid;
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'RLS permitió modificar una disputa fuera del RPC.';
  end if;

  rule_response := public.execute_operational_command(
    'save_collection_rule',
    jsonb_build_object(
      'ruleId', null,
      'name', 'Seguimiento preventivo',
      'offsetDays', -3,
      'channel', 'whatsapp',
      'active', true,
      'requireHumanApproval', true
    ),
    'operation-rule-command'
  );
  if not exists (
    select 1 from public.collection_rules
    where id = (rule_response->>'entityId')::uuid
      and offset_days = -3
      and require_human_approval
  ) then
    raise exception 'La estrategia no se guardó autoritativamente.';
  end if;
  update public.collection_rules
  set name = 'Escritura directa'
  where id = (rule_response->>'entityId')::uuid;
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'RLS permitió modificar una estrategia fuera del RPC.';
  end if;

  if (
    select count(*) from public.audit_events
    where organization_id = '30000000-0000-0000-0000-000000000010'
  ) <> 4 then
    raise exception 'Las mutaciones no generaron cuatro auditorías.';
  end if;
  if (
    select count(*) from public.outbox_events
    where organization_id = '30000000-0000-0000-0000-000000000010'
      and event_type in (
        'collection-task.completed',
        'invoice-dispute.created',
        'invoice-dispute.status-changed',
        'collection-rule.saved'
      )
  ) <> 4 then
    raise exception 'Las mutaciones no generaron cuatro eventos Outbox.';
  end if;
end
$$;

rollback;
