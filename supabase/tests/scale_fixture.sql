\set ON_ERROR_STOP on

\if :{?scale_organizations}
\else
  \set scale_organizations 20
\endif
\if :{?clients_per_organization}
\else
  \set clients_per_organization 25
\endif
\if :{?invoices_per_organization}
\else
  \set invoices_per_organization 500
\endif

insert into auth.users (id)
values ('90000000-0000-0000-0000-000000000001');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone, data_region)
values
  ('90000000-0000-0000-0000-000000000010', 'Scale target', 'PE',
   '20900000001', 'PEN', 'America/Lima', 'south-america-west');

insert into public.organizations
  (name, country_code, tax_id, currency, timezone, data_region)
select
  'Scale organization ' || n,
  pack.country_code,
  '209' || lpad(n::text, 8, '0'),
  pack.default_currency,
  pack.default_timezone,
  pack.data_region
from generate_series(2, :scale_organizations) n
join public.country_packs pack
  on pack.country_code = (array['PE', 'CO', 'EC', 'CL', 'MX'])[
    ((n - 1) % 5) + 1
  ];

insert into public.profiles (id, organization_id, full_name, role)
values (
  '90000000-0000-0000-0000-000000000001',
  '90000000-0000-0000-0000-000000000010',
  'Scale owner',
  'owner'
);

insert into public.clients
  (organization_id, legal_name, tax_id, credit_limit, credit_currency)
select
  organization.id,
  'Scale client ' || client_number,
  '20' || substr(md5(organization.id::text || ':' || client_number), 1, 9),
  1000000,
  organization.currency
from public.organizations organization
cross join generate_series(1, :clients_per_organization) client_number
where organization.name like 'Scale %';

create temporary table scale_clients as
select
  organization_id,
  id,
  row_number() over (partition by organization_id order by id)::integer
    as client_number
from public.clients
where organization_id in (
  select id from public.organizations where name like 'Scale %'
);
create index scale_clients_lookup_idx
  on scale_clients (organization_id, client_number);

insert into public.invoices
  (organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount, status, created_at, updated_at)
select
  organization.id,
  client.id,
  'SCALE-' || invoice_number,
  date '2024-01-01' + (invoice_number % 730),
  date '2024-01-31' + (invoice_number % 730),
  organization.currency,
  100 + (invoice_number % 900),
  100 + (invoice_number % 900),
  'pending'::public.invoice_status,
  (date '2024-01-01' + (invoice_number % 730))::timestamptz,
  (date '2024-01-01' + (invoice_number % 730))::timestamptz
from public.organizations organization
cross join generate_series(1, :invoices_per_organization) invoice_number
join scale_clients client
  on client.organization_id = organization.id
 and client.client_number =
   ((invoice_number - 1) % :clients_per_organization) + 1
where organization.name like 'Scale %';

insert into public.payments
  (organization_id, invoice_id, idempotency_key, currency, amount, paid_at,
   method, reference)
select
  organization_id,
  id,
  'scale-payment-' || number,
  currency,
  original_amount,
  due_at::timestamptz + interval '10 days',
  'transfer',
  'SCALE-' || number
from public.invoices
where number like 'SCALE-%'
  and substring(number from '[0-9]+$')::integer % 5 = 0;

insert into public.payment_promises
  (organization_id, invoice_id, promised_for, promised_amount, currency)
select
  organization_id,
  id,
  due_at + 5,
  outstanding_amount,
  currency
from public.invoices
where number like 'SCALE-%'
  and status = 'pending'
  and substring(number from '[0-9]+$')::integer % 10 = 1;

analyze public.organizations;
analyze public.clients;
analyze public.invoices;
analyze public.payments;
analyze public.payment_promises;

\echo Scale fixture ready:
select
  (select count(*) from public.organizations where name like 'Scale %')
    as organizations,
  (select count(*) from public.invoices where number like 'SCALE-%')
    as invoices,
  (select count(*) from public.payments where reference like 'SCALE-%')
    as payments;
