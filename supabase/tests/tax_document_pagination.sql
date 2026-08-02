\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('53000000-0000-0000-0000-000000000001'),
  ('53000000-0000-0000-0000-000000000002');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('53000000-0000-0000-0000-000000000010',
   'Organización Tributaria A', 'PE', '20530000001', 'PEN', 'America/Lima'),
  ('53000000-0000-0000-0000-000000000020',
   'Organización Tributaria B', 'PE', '20530000002', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role) values
  ('53000000-0000-0000-0000-000000000001',
   '53000000-0000-0000-0000-000000000010', 'Administradora A', 'admin'),
  ('53000000-0000-0000-0000-000000000002',
   '53000000-0000-0000-0000-000000000020', 'Administradora B', 'admin');

insert into public.tax_connections
  (id, organization_id, country_code, provider_key, status)
values
  ('53000000-0000-0000-0000-000000000100',
   '53000000-0000-0000-0000-000000000010', 'PE', 'tax-pe-v1', 'active'),
  ('53000000-0000-0000-0000-000000000200',
   '53000000-0000-0000-0000-000000000020', 'PE', 'tax-pe-v1', 'active');

insert into public.tax_sync_jobs
  (id, organization_id, connection_id, idempotency_key, request_hash,
   date_from, date_to, created_by)
values
  ('53000000-0000-0000-0000-000000001000',
   '53000000-0000-0000-0000-000000000010',
   '53000000-0000-0000-0000-000000000100',
   'tax-page-a', repeat('a', 64), '2026-07-01', '2026-07-31',
   '53000000-0000-0000-0000-000000000001'),
  ('53000000-0000-0000-0000-000000002000',
   '53000000-0000-0000-0000-000000000020',
   '53000000-0000-0000-0000-000000000200',
   'tax-page-b', repeat('b', 64), '2026-07-01', '2026-07-31',
   '53000000-0000-0000-0000-000000000002');

insert into public.tax_documents_staging
  (id, organization_id, job_id, provider_key, external_id, client_tax_id,
   number, issued_at, due_at, currency, amount, payload_hash, created_at)
select
  ('53000000-0000-0000-0000-' || lpad(value::text, 12, '0'))::uuid,
  '53000000-0000-0000-0000-000000000010'::uuid,
  '53000000-0000-0000-0000-000000001000'::uuid,
  'tax-pe-v1', 'external-a-' || value, '20530000100',
  'F530-' || value, '2026-07-01', '2026-07-31', 'PEN', value * 100,
  repeat(value::text, 64),
  timestamptz '2026-07-30 12:00:00+00' - value * interval '1 minute'
from generate_series(1, 5) value;

insert into public.tax_documents_staging
  (id, organization_id, job_id, provider_key, external_id, client_tax_id,
   number, issued_at, due_at, currency, amount, payload_hash, created_at)
values
  ('53000000-0000-0000-0000-000000000099',
   '53000000-0000-0000-0000-000000000020',
   '53000000-0000-0000-0000-000000002000',
   'tax-pe-v1', 'external-private-b', '20530000200', 'F530-B',
   '2026-07-01', '2026-07-31', 'PEN', 900, repeat('9', 64),
   '2026-07-30 13:00:00+00');

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '53000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  first_page jsonb;
  second_page jsonb;
  cursor_value jsonb;
  ids text[];
begin
  first_page := public.tax_document_page_v1(null, null, 2);
  if jsonb_array_length(first_page->'items') <> 2
     or not (first_page->>'hasMore')::boolean then
    raise exception 'La primera página tributaria no respetó el límite.';
  end if;
  if first_page::text like '%external-private-b%' then
    raise exception 'La página tributaria cruzó organizaciones.';
  end if;
  cursor_value := first_page->'nextCursor';
  second_page := public.tax_document_page_v1(
    (cursor_value->>'createdAt')::timestamptz,
    (cursor_value->>'id')::uuid,
    2
  );
  select array_agg(item->>'id')
  into ids
  from jsonb_array_elements(first_page->'items' || second_page->'items') item;
  if cardinality(ids) <> 4
     or cardinality(array(select distinct unnest(ids))) <> 4 then
    raise exception 'El cursor tributario repitió u omitió filas.';
  end if;
end
$$;

rollback;
