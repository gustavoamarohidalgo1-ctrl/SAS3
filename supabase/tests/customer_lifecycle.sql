\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('40000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000002'),
  ('40000000-0000-0000-0000-000000000003');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('40000000-0000-0000-0000-000000000010',
   'Organización Ciclo', 'PE', '20444444444', 'PEN', 'America/Lima');
insert into public.profiles (id, organization_id, full_name, role) values
  ('40000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000010', 'Administradora', 'admin'),
  ('40000000-0000-0000-0000-000000000002',
   '40000000-0000-0000-0000-000000000010', 'Cobrador', 'collector');
insert into public.subscriptions (organization_id, plan, status)
values (
  '40000000-0000-0000-0000-000000000010', 'growth', 'active'
);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '40000000-0000-0000-0000-000000000001', true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

do $$
declare
  client_response jsonb;
  rule_response jsonb;
  portal_response jsonb;
  affected integer;
  consent_events integer;
  observed_state text;
begin
  client_response := public.execute_client_command(
    'save_client',
    jsonb_build_object(
      'name', 'Cliente Ciclo',
      'taxId', '20444444445',
      'contactName', 'Ana',
      'phone', '+51999111222',
      'email', 'ana@example.test',
      'creditLimit', 5000,
      'currency', 'PEN',
      'doNotContact', false
    ),
    'customer-lifecycle-client'
  );
  perform public.record_whatsapp_consent(
    (client_response->>'entityId')::uuid, true, 'written',
    'documento-consentimiento-400', 'customer-lifecycle-consent'
  );
  perform public.record_whatsapp_consent(
    (client_response->>'entityId')::uuid, true, 'written',
    'documento-consentimiento-400', 'customer-lifecycle-consent'
  );
  select count(*) into consent_events
  from public.contact_consent_events
  where client_id = (client_response->>'entityId')::uuid;
  if consent_events <> 1 or not exists (
    select 1 from public.clients
    where id = (client_response->>'entityId')::uuid
      and whatsapp_opt_in_at is not null
  ) then
    raise exception 'El consentimiento no fue idempotente o no quedó vigente.';
  end if;
  begin
    perform public.record_whatsapp_consent(
      (client_response->>'entityId')::uuid, false, 'written',
      'otra-evidencia', 'customer-lifecycle-consent'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCIDM' then
    raise exception 'El consentimiento no protegió la idempotencia: %',
      observed_state;
  end if;
  update public.clients set legal_name = 'Escritura directa'
  where id = (client_response->>'entityId')::uuid;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'RLS permitió modificar directamente un cliente.';
  end if;

  perform public.create_invoice(
    (client_response->>'entityId')::uuid, 'F400-1',
    (clock_timestamp() at time zone 'America/Lima')::date - 30,
    (clock_timestamp() at time zone 'America/Lima')::date,
    'PEN', 500,
    'customer-lifecycle-invoice'
  );
  rule_response := public.execute_operational_command(
    'save_collection_rule',
    jsonb_build_object(
      'ruleId', null, 'name', 'Tarea al vencimiento',
      'offsetDays', 0, 'channel', 'task', 'templateName', null,
      'active', true, 'requireHumanApproval', true
    ),
    'customer-lifecycle-rule'
  );
  perform public.execute_team_command(
    'update_member_role',
    jsonb_build_object(
      'memberId', '40000000-0000-0000-0000-000000000002',
      'role', 'sales'
    ),
    'customer-lifecycle-team'
  );
  portal_response := public.create_payment_link(
    (client_response->>'entityId')::uuid, 24
  );
  perform set_config('test.portal_token', portal_response->>'token', true);
end
$$;

set local role service_role;
do $$
declare
  run_result jsonb;
  exchange_result jsonb;
  statement jsonb;
begin
  run_result := public.run_collection_automation(clock_timestamp(), 100);
  if (run_result->>'tasksCreated')::integer <> 1 then
    raise exception 'El motor no materializó la tarea esperada.';
  end if;
  exchange_result := public.exchange_payment_link(
    current_setting('test.portal_token', true), repeat('a', 64)
  );
  if exchange_result->>'sessionToken' is null then
    raise exception 'El portal no intercambió el enlace por una sesión.';
  end if;
  if public.exchange_payment_link(
    current_setting('test.portal_token', true), repeat('a', 64)
  ) is not null then
    raise exception 'El enlace pudo consumirse más de una vez.';
  end if;
  statement := public.resolve_portal_session(
    exchange_result->>'sessionToken'
  );
  if jsonb_array_length(statement->'invoices') <> 1 then
    raise exception 'El portal no resolvió el estado de cuenta acotado.';
  end if;
end
$$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '40000000-0000-0000-0000-000000000001', true
);
do $$
declare
  client_id uuid;
  invitation jsonb;
begin
  select id into client_id from public.clients
  where organization_id = '40000000-0000-0000-0000-000000000010'
    and tax_id = '20444444445';
  perform public.create_subject_privacy_request(
    'access', client_id, 'Copia de datos del titular',
    'customer-lifecycle-privacy'
  );
  perform public.create_privacy_incident(
    clock_timestamp(), 'Acceso no autorizado bajo investigación.'
  );
  invitation := public.execute_team_command(
    'invite_member',
    jsonb_build_object(
      'email', 'invitada@example.test',
      'role', 'collector'
    ),
    'customer-lifecycle-invite'
  );
  perform set_config(
    'test.invitation_id', invitation->>'entityId', true
  );
end
$$;

set local role service_role;
update public.organization_invitations
set delivery_status = 'sent',
  auth_user_id = '40000000-0000-0000-0000-000000000003'
where id = current_setting('test.invitation_id', true)::uuid;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '40000000-0000-0000-0000-000000000003', true
);
select set_config(
  'request.jwt.claims',
  '{"email":"invitada@example.test","user_metadata":{"full_name":"Invitada"}}',
  true
);
do $$
declare
  accepted jsonb;
begin
  accepted := public.accept_organization_invitation();
  if not (accepted->>'accepted')::boolean then
    raise exception 'La invitación entregada no pudo aceptarse.';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = '40000000-0000-0000-0000-000000000003'
      and organization_id = '40000000-0000-0000-0000-000000000010'
      and role = 'collector'
  ) then
    raise exception 'La aceptación no creó el perfil invitado.';
  end if;
end
$$;

rollback;
