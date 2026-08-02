\set ON_ERROR_STOP on

-- Regresión de 202607310002_rls_tenant_derivation_fix.sql (ADR 0061):
-- las 3 políticas corregidas existen con la derivación canónica (sin
-- auth.uid() directo), un miembro lee solo lo de su organización y el
-- acceso cross-tenant sigue rechazado.

begin;

insert into auth.users (id) values
  ('61000000-0000-0000-0000-000000000001'),
  ('61000000-0000-0000-0000-000000000002'),
  ('61000000-0000-0000-0000-000000000003');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('61000000-0000-0000-0000-000000000010', 'Org Derivación A', 'PE',
   '20610000001', 'PEN', 'America/Lima'),
  ('61000000-0000-0000-0000-000000000020', 'Org Derivación B', 'CL',
   '20610000002', 'CLP', 'America/Santiago');

insert into public.profiles (id, organization_id, full_name, role) values
  ('61000000-0000-0000-0000-000000000001',
   '61000000-0000-0000-0000-000000000010', 'Dueña A', 'owner'),
  ('61000000-0000-0000-0000-000000000002',
   '61000000-0000-0000-0000-000000000010', 'Vendedor A', 'sales'),
  ('61000000-0000-0000-0000-000000000003',
   '61000000-0000-0000-0000-000000000020', 'Dueña B', 'owner');

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency,
   salesperson_id)
values
  ('61000000-0000-0000-0000-000000000100',
   '61000000-0000-0000-0000-000000000010', 'Cliente A Asignado', '20611000001',
   5000, 'PEN', '61000000-0000-0000-0000-000000000002'),
  ('61000000-0000-0000-0000-000000000101',
   '61000000-0000-0000-0000-000000000010', 'Cliente A Sin Asignar',
   '20611000002', 5000, 'PEN', null),
  ('61000000-0000-0000-0000-000000000200',
   '61000000-0000-0000-0000-000000000020', 'Cliente B', '20612000001',
   5000, 'CLP', null);

insert into public.secure_documents
  (organization_id, client_id, kind, file_name, created_by)
values
  ('61000000-0000-0000-0000-000000000010',
   '61000000-0000-0000-0000-000000000100', 'statement', 'a-asignado.pdf',
   '61000000-0000-0000-0000-000000000001'),
  ('61000000-0000-0000-0000-000000000010',
   '61000000-0000-0000-0000-000000000101', 'statement', 'a-sin-asignar.pdf',
   '61000000-0000-0000-0000-000000000001'),
  ('61000000-0000-0000-0000-000000000010',
   '61000000-0000-0000-0000-000000000100', 'privacy_export', 'a-arco.zip',
   '61000000-0000-0000-0000-000000000001'),
  ('61000000-0000-0000-0000-000000000020',
   '61000000-0000-0000-0000-000000000200', 'statement', 'b.pdf',
   '61000000-0000-0000-0000-000000000003');

insert into public.workspace_notification_states
  (organization_id, user_id, notification_key)
values
  ('61000000-0000-0000-0000-000000000010',
   '61000000-0000-0000-0000-000000000001', 'invoice.overdue'),
  ('61000000-0000-0000-0000-000000000010',
   '61000000-0000-0000-0000-000000000002', 'invoice.overdue'),
  ('61000000-0000-0000-0000-000000000020',
   '61000000-0000-0000-0000-000000000003', 'invoice.overdue');

-- Definiciones estáticas: las políticas usan las funciones canónicas y
-- ninguna lee auth.uid() directamente.
do $$
begin
  if not exists (
    select 1
    from pg_proc proc join pg_namespace ns on ns.oid = proc.pronamespace
    where ns.nspname = 'public'
      and proc.proname = 'current_profile_id'
      and proc.prosecdef
      and proc.provolatile = 's'
  ) then
    raise exception
      'public.current_profile_id() no existe o no es stable security definer.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'workspace_notification_states'
      and policyname = 'members read own notification states'
      and qual like '%current_organization_id()%'
      and qual like '%current_profile_id()%'
      and qual not like '%auth.uid()%'
  ) then
    raise exception
      'La política de notification states no usa las funciones canónicas.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'secure_documents'
      and policyname = 'authorized members read secure documents'
      and qual like '%current_profile_id()%'
      and qual not like '%auth.uid()%'
  ) then
    raise exception
      'La política de secure_documents no usa public.current_profile_id().';
  end if;

  -- La política de broadcast solo existe cuando la extensión Realtime está
  -- presente (los entornos PostgreSQL puros no la cargan).
  if to_regclass('realtime.messages') is not null
    and not exists (
      select 1 from pg_policies
      where schemaname = 'realtime'
        and tablename = 'messages'
        and policyname = 'members receive organization broadcasts'
        and qual like '%current_organization_id()%'
        and qual not like '%auth.uid()%'
    )
  then
    raise exception
      'La política de broadcast no usa public.current_organization_id().';
  end if;
end
$$;

-- Dueña A (owner, org A): ve solo sus estados de notificación y todos los
-- documentos de su organización (incluida la exportación ARCO), ninguno de B.
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '61000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

do $$
declare
  visible_states integer;
  visible_documents integer;
begin
  if public.current_profile_id() <> '61000000-0000-0000-0000-000000000001' then
    raise exception 'current_profile_id() no devolvió al actor de la sesión.';
  end if;
  select count(*) into visible_states
  from public.workspace_notification_states;
  if visible_states <> 1 then
    raise exception 'La dueña A vio % estados de notificación; se esperaba 1.',
      visible_states;
  end if;
  if exists (
    select 1 from public.workspace_notification_states
    where organization_id = '61000000-0000-0000-0000-000000000020'
  ) then
    raise exception 'Cross-tenant: la dueña A vio estados de la org B.';
  end if;
  select count(*) into visible_documents from public.secure_documents;
  if visible_documents <> 3 then
    raise exception 'La dueña A vio % documentos; se esperaban 3 (su org).',
      visible_documents;
  end if;
  if exists (
    select 1 from public.secure_documents
    where organization_id = '61000000-0000-0000-0000-000000000020'
  ) then
    raise exception 'Cross-tenant: la dueña A vio documentos de la org B.';
  end if;
end
$$;

-- Vendedor A (sales, org A): ve solo sus propios estados y únicamente el
-- documento del cliente que tiene asignado (nunca la exportación ARCO ni
-- los de clientes ajenos o de la org B).
select set_config(
  'request.jwt.claim.sub',
  '61000000-0000-0000-0000-000000000002',
  true
);

do $$
declare
  visible_states integer;
  visible_documents integer;
begin
  select count(*) into visible_states
  from public.workspace_notification_states;
  if visible_states <> 1 then
    raise exception 'El vendedor A vio % estados; se esperaba 1 (los suyos).',
      visible_states;
  end if;
  select count(*) into visible_documents from public.secure_documents;
  if visible_documents <> 1 then
    raise exception 'El vendedor A vio % documentos; se esperaba 1.',
      visible_documents;
  end if;
  if not exists (
    select 1 from public.secure_documents
    where file_name = 'a-asignado.pdf'
  ) then
    raise exception 'El vendedor A no vio el documento de su cliente.';
  end if;
  if exists (
    select 1 from public.secure_documents
    where kind = 'privacy_export'
  ) then
    raise exception 'El vendedor A pudo leer una exportación ARCO.';
  end if;
end
$$;

-- Dueña B (owner, org B): su organización queda intacta y no ve nada de A.
select set_config(
  'request.jwt.claim.sub',
  '61000000-0000-0000-0000-000000000003',
  true
);

do $$
declare
  visible_states integer;
  visible_documents integer;
begin
  select count(*) into visible_states
  from public.workspace_notification_states;
  if visible_states <> 1 then
    raise exception 'La dueña B vio % estados; se esperaba 1.',
      visible_states;
  end if;
  select count(*) into visible_documents from public.secure_documents;
  if visible_documents <> 1 then
    raise exception 'La dueña B vio % documentos; se esperaba 1 (su org).',
      visible_documents;
  end if;
  if exists (
    select 1 from public.secure_documents
    where organization_id = '61000000-0000-0000-0000-000000000010'
  ) then
    raise exception 'Cross-tenant: la dueña B vio documentos de la org A.';
  end if;
end
$$;

rollback;
