\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('52000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone, financial_approval_threshold)
values ('52000000-0000-0000-0000-000000000010', 'Control financiero', 'PE',
  '20520000001', 'PEN', 'America/Lima', 100);
insert into public.profiles (id, organization_id, full_name, role) values
  ('52000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000010', 'Solicitante', 'collector'),
  ('52000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000010', 'Aprobadora', 'admin');
insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values ('52000000-0000-0000-0000-000000000100', '52000000-0000-0000-0000-000000000010',
  'Cliente controlado', '20520000002', 1000, 'PEN');
insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values ('52000000-0000-0000-0000-000000001001', '52000000-0000-0000-0000-000000000010',
  '52000000-0000-0000-0000-000000000100', 'CTRL-1', current_date,
  current_date + 30, 'PEN', 100, 100);
insert into public.collection_rules
  (id, organization_id, name, offset_days, channel, active)
values ('52000000-0000-0000-0000-000000002001', '52000000-0000-0000-0000-000000000010',
  'Regla base', 3, 'whatsapp', false);
update public.organizations set enforce_rule_approval = true
where id = '52000000-0000-0000-0000-000000000010';

set local role authenticated;
select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select public.request_financial_approval(
  'bulk_payment', jsonb_build_object(
    'paymentItems', jsonb_build_array(jsonb_build_object(
      'invoiceId', '52000000-0000-0000-0000-000000001001', 'amount', 100, 'currency', 'PEN')),
    'method', 'transfer', 'reference', 'CONTROL-1'),
  100, 'PEN', 'Pago excepcional validado por tesorería', 'approval-command-001');

select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select public.decide_financial_approval(
  (select id from public.financial_approval_requests where idempotency_key = 'approval-command-001'),
  'approve', 'Validado contra extracto bancario');

select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000001', true);
select public.submit_collection_rule_version(
  '52000000-0000-0000-0000-000000002001',
  jsonb_build_object('name', 'Regla aprobada', 'offsetDays', 5,
    'channel', 'whatsapp', 'active', true, 'requireHumanApproval', true));
select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000002', true);
select public.decide_collection_rule_version(
  (select id from public.collection_rule_versions where rule_id = '52000000-0000-0000-0000-000000002001'),
  'publish', 'Playbook revisado por operaciones');

select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000001', true);
select public.register_bulk_payment(
  jsonb_build_array(jsonb_build_object(
    'invoiceId', '52000000-0000-0000-0000-000000001001', 'amount', 100, 'currency', 'PEN')),
  'transfer', 'CONTROL-1', 'bulk-control-command-001');

select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000002', true);
select public.configure_role_permission('collector', 'payments.refund', true);
select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000001', true);
select public.request_payment_refund(
  (select id from public.payments where reference='CONTROL-1'), 25,
  'Devolución parcial por cobro duplicado confirmado');
select set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000002', true);
select public.decide_payment_refund(
  (select id from public.payment_refunds limit 1), 'approve',
  'Aprobada contra la evidencia bancaria adjunta');

do $$
declare health jsonb;
begin
  if (select status from public.financial_approval_requests
      where idempotency_key = 'approval-command-001') <> 'consumed' then
    raise exception 'La aprobación no fue consumida.';
  end if;
  if (select name from public.collection_rules
      where id = '52000000-0000-0000-0000-000000002001') <> 'Regla aprobada' then
    raise exception 'La versión aprobada no fue publicada.';
  end if;
  if (select count(*) from public.ledger_entries) <> 2
     or (select sum(case when direction='debit' then amount else -amount end)
         from public.ledger_entries) <> 0 then
    raise exception 'El asiento del pago no quedó balanceado.';
  end if;
  if (select status from public.payment_refunds limit 1) <> 'approved' then
    raise exception 'La devolución no conservó separación solicitante/aprobador.';
  end if;
  perform set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000001', true);
  if not public.current_member_has_permission('payments.refund') then
    raise exception 'El permiso granular de devolución no fue aplicado.';
  end if;
  health := public.workspace_operational_health();
  if health->>'pendingApprovals' <> '0' then raise exception 'La salud no es autoritativa.'; end if;
  perform set_config('request.jwt.claim.sub', '52000000-0000-0000-0000-000000000002', true);
  if not (public.verify_workspace_audit_chain()->>'valid')::boolean then
    raise exception 'La cadena de auditoría no es válida.';
  end if;
end $$;

reset role;
select set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare claimed jsonb; selected_sequence bigint; selected_hash text;
begin
  claimed := public.claim_approved_payment_refunds(20);
  if jsonb_array_length(claimed) <> 1
     or claimed->0->>'providerIntentId' is not null then
    raise exception 'El reclamo de devoluciones no preservó la conciliación requerida: %', claimed;
  end if;
  update public.payment_refunds set status='failed'
  where id=(claimed->0->>'id')::uuid;
  insert into public.dead_letter_events
    (organization_id,source,source_event_id,payload,attempts,last_error)
  values ('52000000-0000-0000-0000-000000000010','payment-refund',
    claimed->0->>'id',jsonb_build_object('id',claimed->0->>'id'),1,'Fallo simulado');
  if public.capture_financial_slo_windows() <> 1 then
    raise exception 'No se capturó la ventana SLO financiera.';
  end if;
  select chain_sequence,event_hash into selected_sequence,selected_hash
  from public.audit_events where organization_id='52000000-0000-0000-0000-000000000010'
  order by chain_sequence desc limit 1;
  perform public.record_external_audit_anchor(
    '52000000-0000-0000-0000-000000000010',selected_sequence,selected_hash,'test-anchor-001');
  if not exists (select 1 from public.audit_chain_anchors
      where anchor_source='external-worker' and external_reference='test-anchor-001') then
    raise exception 'El anclaje externo no quedó verificable.';
  end if;
end $$;

select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select public.decide_dead_letter_event(
  (select id from public.dead_letter_events where source='payment-refund'),
  'replay','Reintento autorizado después de revisar la pasarela');
do $$ begin
  if (select status from public.payment_refunds limit 1) <> 'approved'
     or (select status from public.dead_letter_events where source='payment-refund') <> 'replayed' then
    raise exception 'El replay no reencoló la operación idempotente.';
  end if;
end $$;

rollback;
