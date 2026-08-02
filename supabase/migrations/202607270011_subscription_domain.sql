-- migration-mode: expand
-- description: Dominio de suscripciones, capacidades y adaptador idempotente de facturación.

create table public.subscription_plan_catalog (
  plan text primary key
    check (plan in ('trial', 'starter', 'growth', 'pro')),
  display_name text not null check (length(trim(display_name)) between 3 and 60),
  sort_order smallint not null unique check (sort_order between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.subscription_plan_prices (
  plan text not null references public.subscription_plan_catalog(plan),
  currency text not null
    check (public.currency_fraction_digits(currency) is not null),
  monthly_price_minor bigint not null check (monthly_price_minor >= 0),
  primary key (plan, currency)
);

create table public.subscription_plan_entitlements (
  plan text not null references public.subscription_plan_catalog(plan),
  entitlement_key text not null
    check (entitlement_key ~ '^[a-z][a-z0-9_]{2,63}$'),
  entitlement_value jsonb not null,
  primary key (plan, entitlement_key),
  check (jsonb_typeof(entitlement_value) in ('boolean', 'number'))
);

alter table public.subscriptions
  add column cancel_at_period_end boolean not null default false,
  add column updated_at timestamptz not null default now();

create table private.subscription_provider_references (
  subscription_id uuid primary key
    references public.subscriptions(id) on delete cascade,
  provider text not null check (provider ~ '^[a-z0-9_-]{2,40}$'),
  provider_customer_id text not null,
  provider_subscription_id text not null,
  updated_at timestamptz not null default clock_timestamp(),
  unique (provider, provider_subscription_id)
);

create table private.subscription_provider_events (
  provider text not null check (provider ~ '^[a-z0-9_-]{2,40}$'),
  event_id text not null check (length(event_id) between 3 and 200),
  request_hash bytea not null check (octet_length(request_hash) = 32),
  response_body jsonb not null,
  processed_at timestamptz not null default clock_timestamp(),
  primary key (provider, event_id)
);

insert into public.subscription_plan_catalog
  (plan, display_name, sort_order)
values
  ('trial', 'Prueba', 0),
  ('starter', 'Inicial', 10),
  ('growth', 'Crecimiento', 20),
  ('pro', 'Profesional', 30);

insert into public.subscription_plan_prices
  (plan, currency, monthly_price_minor)
values
  ('trial', 'PEN', 0), ('trial', 'COP', 0), ('trial', 'USD', 0),
  ('trial', 'CLP', 0), ('trial', 'MXN', 0),
  ('starter', 'PEN', 9900), ('starter', 'COP', 99000),
  ('starter', 'USD', 2900), ('starter', 'CLP', 24900),
  ('starter', 'MXN', 49900),
  ('growth', 'PEN', 24900), ('growth', 'COP', 249000),
  ('growth', 'USD', 6900), ('growth', 'CLP', 59900),
  ('growth', 'MXN', 119900),
  ('pro', 'PEN', 49900), ('pro', 'COP', 499000),
  ('pro', 'USD', 12900), ('pro', 'CLP', 119900),
  ('pro', 'MXN', 239900);

insert into public.subscription_plan_entitlements
  (plan, entitlement_key, entitlement_value)
values
  ('trial', 'invoices_per_month', '500'), ('trial', 'users', '5'),
  ('trial', 'api_access', 'true'), ('trial', 'automation', 'true'),
  ('starter', 'invoices_per_month', '100'), ('starter', 'users', '2'),
  ('starter', 'api_access', 'false'), ('starter', 'automation', 'false'),
  ('growth', 'invoices_per_month', '500'), ('growth', 'users', '5'),
  ('growth', 'api_access', 'true'), ('growth', 'automation', 'true'),
  ('pro', 'invoices_per_month', '2000'), ('pro', 'users', '20'),
  ('pro', 'api_access', 'true'), ('pro', 'automation', 'true');

create or replace function public.current_subscription()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  result jsonb;
begin
  if current_org_id is null or public.current_member_role() is null then
    raise exception 'La sesión no pertenece a una organización.'
      using errcode = '28000';
  end if;

  select jsonb_build_object(
    'plan', coalesce(subscription.plan, 'trial'),
    'planName', catalog.display_name,
    'status', coalesce(subscription.status, 'trialing'),
    'currency', organization.currency,
    'currencyFractionDigits',
      public.currency_fraction_digits(organization.currency),
    'monthlyPriceMinor', price.monthly_price_minor,
    'trialEndsAt', subscription.trial_ends_at,
    'currentPeriodEndsAt', subscription.current_period_ends_at,
    'cancelAtPeriodEnd',
      coalesce(subscription.cancel_at_period_end, false),
    'entitlements', (
      select jsonb_object_agg(
        entitlement.entitlement_key,
        entitlement.entitlement_value
      )
      from public.subscription_plan_entitlements entitlement
      where entitlement.plan = catalog.plan
    )
  )
  into result
  from public.organizations organization
  left join public.subscriptions subscription
    on subscription.organization_id = organization.id
  join public.subscription_plan_catalog catalog
    on catalog.plan = coalesce(subscription.plan, 'trial')
  join public.subscription_plan_prices price
    on price.plan = catalog.plan
   and price.currency = organization.currency
  where organization.id = current_org_id;

  return result;
end;
$$;

create or replace function public.apply_subscription_provider_event(
  requested_provider text,
  requested_event_id text,
  requested_organization_id uuid,
  requested_plan text,
  requested_status text,
  requested_provider_customer_id text,
  requested_provider_subscription_id text,
  requested_trial_ends_at timestamptz default null,
  requested_current_period_ends_at timestamptz default null,
  requested_cancel_at_period_end boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  normalized_provider text := lower(trim(requested_provider));
  request_digest bytea;
  previous_subscription public.subscriptions%rowtype;
  subscription_id_value uuid;
  response jsonb;
  prior_event private.subscription_provider_events%rowtype;
  effective_at timestamptz := clock_timestamp();
begin
  if normalized_provider !~ '^[a-z0-9_-]{2,40}$'
     or length(requested_event_id) not between 3 and 200
     or requested_plan not in ('trial', 'starter', 'growth', 'pro')
     or requested_status not in ('trialing', 'active', 'past_due', 'cancelled')
     or nullif(trim(requested_provider_customer_id), '') is null
     or nullif(trim(requested_provider_subscription_id), '') is null then
    raise exception 'El evento de facturación no es válido.';
  end if;
  if not exists (
    select 1 from public.organizations
    where id = requested_organization_id
  ) then
    raise exception 'La organización no existe.';
  end if;
  if requested_status in ('active', 'past_due')
     and requested_current_period_ends_at is null then
    raise exception 'El periodo vigente es obligatorio para este estado.';
  end if;

  request_digest := digest(
    jsonb_build_object(
      'organizationId', requested_organization_id,
      'plan', requested_plan,
      'status', requested_status,
      'providerCustomerId', requested_provider_customer_id,
      'providerSubscriptionId', requested_provider_subscription_id,
      'trialEndsAt', requested_trial_ends_at,
      'currentPeriodEndsAt', requested_current_period_ends_at,
      'cancelAtPeriodEnd', requested_cancel_at_period_end
    )::text,
    'sha256'
  );

  perform pg_advisory_xact_lock(
    hashtext(normalized_provider || ':' || requested_event_id)
  );
  select * into prior_event
  from private.subscription_provider_events
  where provider = normalized_provider and event_id = requested_event_id;
  if found then
    if prior_event.request_hash <> request_digest then
      raise exception 'El evento ya existe con otro contenido.';
    end if;
    return prior_event.response_body || jsonb_build_object('duplicate', true);
  end if;

  select * into previous_subscription
  from public.subscriptions
  where organization_id = requested_organization_id
  for update;
  if found
     and previous_subscription.status in ('active', 'past_due')
     and requested_status = 'trialing' then
    raise exception 'La transición de suscripción no es válida.';
  end if;

  insert into public.subscriptions (
    organization_id, plan, status, trial_ends_at,
    current_period_ends_at, cancel_at_period_end, updated_at
  )
  values (
    requested_organization_id, requested_plan, requested_status,
    requested_trial_ends_at, requested_current_period_ends_at,
    requested_cancel_at_period_end, effective_at
  )
  on conflict (organization_id) do update
  set plan = excluded.plan,
      status = excluded.status,
      trial_ends_at = excluded.trial_ends_at,
      current_period_ends_at = excluded.current_period_ends_at,
      cancel_at_period_end = excluded.cancel_at_period_end,
      updated_at = excluded.updated_at
  returning id into subscription_id_value;

  insert into private.subscription_provider_references (
    subscription_id, provider, provider_customer_id,
    provider_subscription_id, updated_at
  )
  values (
    subscription_id_value, normalized_provider,
    requested_provider_customer_id, requested_provider_subscription_id,
    effective_at
  )
  on conflict (subscription_id) do update
  set provider = excluded.provider,
      provider_customer_id = excluded.provider_customer_id,
      provider_subscription_id = excluded.provider_subscription_id,
      updated_at = excluded.updated_at;

  insert into public.audit_events (
    organization_id, entity_type, entity_id, action, metadata
  )
  values (
    requested_organization_id, 'subscription', subscription_id_value,
    'provider_transition',
    jsonb_build_object(
      'provider', normalized_provider,
      'eventId', requested_event_id,
      'previousPlan', previous_subscription.plan,
      'previousStatus', previous_subscription.status,
      'plan', requested_plan,
      'status', requested_status
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  )
  values (
    requested_organization_id, 'subscription', subscription_id_value,
    'subscription.changed', 1,
    jsonb_build_object(
      'plan', requested_plan,
      'status', requested_status,
      'effectiveAt', effective_at,
      'previousPlan', previous_subscription.plan,
      'previousStatus', previous_subscription.status
    )
  );

  response := jsonb_build_object(
    'subscriptionId', subscription_id_value,
    'plan', requested_plan,
    'status', requested_status,
    'effectiveAt', effective_at,
    'duplicate', false
  );
  insert into private.subscription_provider_events (
    provider, event_id, request_hash, response_body
  )
  values (
    normalized_provider, requested_event_id, request_digest, response
  );
  return response;
end;
$$;

grant select on
  public.subscription_plan_catalog,
  public.subscription_plan_prices,
  public.subscription_plan_entitlements
to authenticated;
revoke select on public.subscriptions from authenticated;

alter table public.subscription_plan_catalog enable row level security;
alter table public.subscription_plan_prices enable row level security;
alter table public.subscription_plan_entitlements enable row level security;

create policy "authenticated members read subscription catalog"
on public.subscription_plan_catalog for select to authenticated using (true);
create policy "authenticated members read subscription prices"
on public.subscription_plan_prices for select to authenticated using (true);
create policy "authenticated members read subscription entitlements"
on public.subscription_plan_entitlements for select to authenticated using (true);

revoke all on function public.current_subscription() from public, anon;
grant execute on function public.current_subscription() to authenticated;
revoke all on function public.apply_subscription_provider_event(
  text, text, uuid, text, text, text, text, timestamptz, timestamptz, boolean
) from public, anon, authenticated;
grant execute on function public.apply_subscription_provider_event(
  text, text, uuid, text, text, text, text, timestamptz, timestamptz, boolean
) to service_role;
