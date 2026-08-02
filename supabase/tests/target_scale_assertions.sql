\set ON_ERROR_STOP on

do $$
declare
  expected_organizations bigint :=
    current_setting('cobraclaro.target_scale_organizations')::bigint;
  expected_clients_per_organization bigint :=
    current_setting('cobraclaro.target_clients_per_organization')::bigint;
  expected_invoices_per_organization bigint :=
    current_setting('cobraclaro.target_invoices_per_organization')::bigint;
  organization_count bigint;
  client_count bigint;
  invoice_count bigint;
  payment_count bigint;
  promise_count bigint;
  country_count bigint;
  smallest_country bigint;
  largest_country bigint;
  smallest_tenant bigint;
  largest_tenant bigint;
  pen_original_amount numeric;
begin
  select count(*) into organization_count
  from public.organizations
  where name like 'Scale %';
  select count(*) into client_count
  from public.clients
  where organization_id in (
    select id from public.organizations where name like 'Scale %'
  );
  select count(*), coalesce(sum(original_amount), 0)
  into invoice_count, pen_original_amount
  from public.invoices
  where number like 'SCALE-%'
    and currency = 'PEN';
  select count(*) into payment_count
  from public.payments
  where reference like 'SCALE-%';
  select count(*) into promise_count
  from public.payment_promises
  where invoice_id in (
    select id from public.invoices where number like 'SCALE-%'
  );

  select count(*), min(regional_count), max(regional_count)
  into country_count, smallest_country, largest_country
  from (
    select country_code, count(*) as regional_count
    from public.organizations
    where name like 'Scale %'
    group by country_code
  ) regional_distribution;

  select min(tenant_count), max(tenant_count)
  into smallest_tenant, largest_tenant
  from (
    select organization_id, count(*) as tenant_count
    from public.invoices
    where number like 'SCALE-%'
    group by organization_id
  ) tenant_distribution;

  if organization_count <> expected_organizations
     or client_count
       <> expected_organizations * expected_clients_per_organization
     or (
       select count(*)
       from public.invoices
       where number like 'SCALE-%'
     ) <> expected_organizations * expected_invoices_per_organization
     or payment_count
       <> expected_organizations
          * floor(expected_invoices_per_organization::numeric / 5)
     or promise_count
       <> expected_organizations
          * ceil(expected_invoices_per_organization::numeric / 10)
     or smallest_tenant <> expected_invoices_per_organization
     or largest_tenant <> expected_invoices_per_organization then
    raise exception 'El fixture no alcanzó el volumen objetivo.';
  end if;
  if expected_organizations >= 2000 and (
    country_count <> 5
    or smallest_country <> 400
    or largest_country <> 400
  ) then
    raise exception 'Las 2,000 organizaciones no se distribuyeron 400 por país.';
  end if;
  if expected_organizations >= 2000
     and expected_invoices_per_organization >= 5000
     and pen_original_amount < 1000000000 then
    raise exception 'El volumen PEN no alcanzó S/1,000 millones: %.',
      pen_original_amount;
  end if;
end
$$;

set role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '90000000-0000-0000-0000-000000000001',
  false
);

do $$
declare
  expected_invoices bigint :=
    current_setting('cobraclaro.target_invoices_per_organization')::bigint;
  visible_invoices bigint;
  visible_countries bigint;
begin
  select count(*), count(distinct organization.country_code)
  into visible_invoices, visible_countries
  from public.invoices invoice
  join public.organizations organization
    on organization.id = invoice.organization_id;
  if visible_invoices <> expected_invoices or visible_countries <> 1 then
    raise exception
      'RLS de escala expuso % facturas en % países; esperaba %/1.',
      visible_invoices, visible_countries, expected_invoices;
  end if;
end
$$;

reset role;

select json_build_object(
  'status', 'passed',
  'organizations', (
    select count(*) from public.organizations where name like 'Scale %'
  ),
  'countries', (
    select count(distinct country_code)
    from public.organizations where name like 'Scale %'
  ),
  'clients', (
    select count(*) from public.clients
    where organization_id in (
      select id from public.organizations where name like 'Scale %'
    )
  ),
  'invoices', (
    select count(*) from public.invoices where number like 'SCALE-%'
  ),
  'payments', (
    select count(*) from public.payments where reference like 'SCALE-%'
  ),
  'promises', (
    select count(*) from public.payment_promises
  ),
  'penOriginalAmount', (
    select sum(original_amount)
    from public.invoices
    where number like 'SCALE-%' and currency = 'PEN'
  ),
  'databaseSizeBytes', pg_database_size(current_database())
) as target_scale_evidence;
