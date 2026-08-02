\set ON_ERROR_STOP on

begin;

create temporary table analytics_fixture_organizations (
  organization_id uuid primary key,
  country_code text not null,
  currency text not null,
  fixture_month date not null,
  cohort text not null,
  sequence_number integer not null
);

do $$
declare
  small_month date :=
    (date_trunc('month', current_date) - interval '4 months')::date;
  healthy_month date :=
    (date_trunc('month', current_date) - interval '3 months')::date;
  dominant_month date :=
    (date_trunc('month', current_date) - interval '2 months')::date;
  organization_id uuid;
  client_id uuid;
  country text;
  currency_code text;
  timezone_name text;
  region_name text;
  cohort_name text;
  fixture_month date;
  organization_total integer;
  invoice_total integer;
  invoice_amount numeric;
  outstanding_amount numeric;
begin
  for cohort_name, country, currency_code, timezone_name, region_name,
      fixture_month, organization_total, invoice_total
  in
    select * from (values
      ('small-pe', 'PE', 'PEN', 'America/Lima', 'south-america-west',
       small_month, 19, 1),
      ('healthy-pe', 'PE', 'PEN', 'America/Lima', 'south-america-west',
       healthy_month, 20, 10),
      ('healthy-cl', 'CL', 'CLP', 'America/Santiago', 'south-america-west',
       healthy_month, 20, 10),
      ('dominant-pe', 'PE', 'PEN', 'America/Lima', 'south-america-west',
       dominant_month, 20, 1)
    ) configured(
      cohort, country_code, currency, timezone_value, region_value,
      month_value, organizations, invoices
    )
  loop
    for organization_index in 1..organization_total loop
      organization_id := gen_random_uuid();
      client_id := gen_random_uuid();
      insert into public.organizations (
        id, name, country_code, tax_id, currency, timezone, data_region
      )
      values (
        organization_id,
        'Analytics canary ' || cohort_name || ' ' || organization_index,
        country,
        cohort_name || '-' || organization_index,
        currency_code,
        timezone_name,
        region_name
      );
      insert into analytics_fixture_organizations
      values (
        organization_id, country, currency_code, fixture_month,
        cohort_name, organization_index
      );
      insert into public.clients (
        id, organization_id, legal_name, tax_id, credit_limit,
        credit_currency
      )
      values (
        client_id, organization_id,
        'Analytics client ' || organization_index,
        cohort_name || '-client-' || organization_index,
        case when currency_code = 'CLP' then 10000000 else 100000 end,
        currency_code
      );

      for invoice_index in 1..invoice_total loop
        invoice_amount := case
          when cohort_name = 'healthy-cl' then 123456
          when cohort_name = 'dominant-pe' and organization_index = 1
            then 100000
          when cohort_name = 'dominant-pe' then 100
          else 1234.56
        end;
        outstanding_amount := case
          when cohort_name = 'healthy-cl' then 100000
          when cohort_name = 'healthy-pe' then 700
          else invoice_amount
        end;
        insert into public.invoices (
          organization_id, client_id, number, issued_at, due_at, currency,
          original_amount, outstanding_amount
        )
        values (
          organization_id, client_id,
          'AN-' || invoice_index,
          fixture_month + 5,
          fixture_month + 10,
          currency_code,
          invoice_amount,
          outstanding_amount
        );
      end loop;
    end loop;
  end loop;
end
$$;

set local role service_role;

do $$
declare
  small_month date :=
    (date_trunc('month', current_date) - interval '4 months')::date;
  result jsonb;
begin
  result := public.refresh_regional_portfolio_analytics(small_month);
  if (result ->> 'duplicate')::boolean
     or (result ->> 'candidateCohortCount')::integer <> 1
     or (result ->> 'publishedCohortCount')::integer <> 0
     or (result ->> 'suppressedCohortCount')::integer <> 1 then
    raise exception 'Una cohorte de 19 empresas no fue suprimida: %.', result;
  end if;
end
$$;

reset role;

do $$
declare
  small_month date :=
    (date_trunc('month', current_date) - interval '4 months')::date;
  organization_id uuid := gen_random_uuid();
  client_id uuid := gen_random_uuid();
begin
  insert into public.organizations (
    id, name, country_code, tax_id, currency, timezone, data_region
  )
  values (
    organization_id, 'Analytics canary late twentieth', 'PE',
    'small-pe-20', 'PEN', 'America/Lima', 'south-america-west'
  );
  insert into public.clients (
    id, organization_id, legal_name, tax_id, credit_limit, credit_currency
  )
  values (
    client_id, organization_id, 'Analytics client late twentieth',
    'small-pe-client-20', 100000, 'PEN'
  );
  insert into public.invoices (
    organization_id, client_id, number, issued_at, due_at, currency,
    original_amount, outstanding_amount
  )
  values (
    organization_id, client_id, 'AN-1', small_month + 5, small_month + 10,
    'PEN', 1234.56, 1234.56
  );
end
$$;

set local role service_role;

do $$
declare
  small_month date :=
    (date_trunc('month', current_date) - interval '4 months')::date;
  healthy_month date :=
    (date_trunc('month', current_date) - interval '3 months')::date;
  dominant_month date :=
    (date_trunc('month', current_date) - interval '2 months')::date;
  result jsonb;
  row_count integer;
begin
  result := public.refresh_regional_portfolio_analytics(small_month);
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La publicación mensual no fue idempotente.';
  end if;
  select count(*) into row_count
  from public.regional_portfolio_analytics(small_month, small_month);
  if row_count <> 0 then
    raise exception 'La reejecución permitió inferir la vigésima empresa.';
  end if;

  result := public.refresh_regional_portfolio_analytics(healthy_month);
  if (result ->> 'publishedCohortCount')::integer <> 2
     or (result ->> 'suppressedCohortCount')::integer <> 0 then
    raise exception 'Las cohortes regionales saludables son incorrectas: %.',
      result;
  end if;
  select count(*) into row_count
  from public.regional_portfolio_analytics(healthy_month, healthy_month);
  if row_count <> 2 then
    raise exception 'Las monedas o países se mezclaron: % filas.', row_count;
  end if;
  if not exists (
    select 1
    from public.regional_portfolio_analytics(healthy_month, healthy_month)
    where country_code = 'PE'
      and currency = 'PEN'
      and organization_count_bucket = 20
      and invoice_count_bucket = 200
      and overdue_invoice_count_bucket = 200
      and original_amount_bucket = 240000
      and outstanding_amount_bucket = 140000
      and collection_rate_bucket_bps = 4100
      and max_organization_share_bucket_bps = 500
      and policy_version = 'regional-k20-v1'
  ) then
    raise exception 'El redondeo PEN no conserva el contrato de privacidad.';
  end if;
  if not exists (
    select 1
    from public.regional_portfolio_analytics(healthy_month, healthy_month)
    where country_code = 'CL'
      and currency = 'CLP'
      and organization_count_bucket = 20
      and invoice_count_bucket = 200
      and original_amount_bucket = 24000000
      and outstanding_amount_bucket = 20000000
      and max_organization_share_bucket_bps = 500
  ) then
    raise exception 'El redondeo CLP mezcló precisión o moneda.';
  end if;

  result := public.refresh_regional_portfolio_analytics(dominant_month);
  if (result ->> 'publishedCohortCount')::integer <> 0
     or (result ->> 'suppressedCohortCount')::integer <> 1 then
    raise exception 'Una empresa dominante no suprimió la cohorte: %.', result;
  end if;
end
$$;

do $$
declare
  rejected boolean := false;
begin
  begin
    perform public.refresh_regional_portfolio_analytics(
      date_trunc('month', current_date)::date
    );
  exception when others then
    rejected := true;
  end;
  if not rejected then
    raise exception 'La analítica publicó un mes aún abierto.';
  end if;
end
$$;

reset role;

do $$
declare
  mutation_blocked boolean := false;
  sensitive_columns integer;
  exposed_columns text[];
begin
  begin
    update private.regional_portfolio_metrics_monthly
    set organization_count_bucket = organization_count_bucket + 5;
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'La métrica regional publicada pudo modificarse.';
  end if;

  select count(*) into sensitive_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name in (
      'regional_analytics_runs',
      'regional_portfolio_metrics_monthly'
    )
    and column_name in (
      'organization_id', 'client_id', 'invoice_id', 'user_id', 'actor_id',
      'tax_id', 'email', 'phone', 'legal_name', 'invoice_number'
    );
  if sensitive_columns <> 0 then
    raise exception 'La analítica materializada contiene identificadores.';
  end if;

  select array_agg(parameter_name order by ordinal_position)
  into exposed_columns
  from information_schema.parameters
  where specific_schema = 'public'
    and specific_name like 'regional_portfolio_analytics_%'
    and parameter_mode = 'OUT';
  if exposed_columns && array[
    'organization_id', 'client_id', 'invoice_id', 'source_digest'
  ] then
    raise exception 'El contrato analítico expone datos exactos o privados.';
  end if;

  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.refresh_regional_portfolio_analytics(date)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.regional_portfolio_analytics(date,date)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.purge_regional_analytics(date)',
       'EXECUTE'
     ) then
    raise exception 'authenticated accede a la analítica regional privada.';
  end if;
end
$$;

insert into private.regional_analytics_runs (
  month_start, policy_version, candidate_cohort_count,
  published_cohort_count, suppressed_cohort_count, source_digest
)
values (
  date '2020-01-01', 'regional-retention-test', 0, 0, 0, repeat('f', 64)
);

set local role service_role;

do $$
begin
  if public.purge_regional_analytics(date '2021-01-01') <> 1 then
    raise exception 'La retención no eliminó la publicación analítica antigua.';
  end if;
end
$$;

rollback;
