-- CobraClaro: esquema inicial para PostgreSQL/Supabase.
-- Ejecutar en un proyecto nuevo después de habilitar pgcrypto.

-- migration-mode: baseline
-- immutable-after: 2026-07-27
-- description: Estado inicial validado antes de la cadena expand-contract.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create type public.member_role as enum ('owner', 'admin', 'collector', 'sales');
create type public.risk_level as enum ('healthy', 'watch', 'critical');
create type public.invoice_status as enum ('pending', 'promised', 'paid', 'cancelled');
create type public.message_direction as enum ('outbound', 'inbound');
create type public.message_status as enum ('queued', 'sent', 'delivered', 'read', 'failed');
create type public.api_scope as enum
  ('portfolio:read', 'client-risks:read', 'invoices:read', 'clients:read');
create type public.outbox_delivery_status as enum
  ('pending', 'processing', 'delivered', 'failed');
create type public.tax_sync_status as enum
  ('queued', 'processing', 'completed', 'failed');
create type public.bank_sync_status as enum
  ('queued', 'processing', 'completed', 'failed');

create or replace function public.api_scopes_are_unique(scopes public.api_scope[])
returns boolean
language sql
immutable
strict
parallel safe
as $$
  select count(*) = count(distinct scope)
  from unnest(scopes) as scope
$$;

create or replace function public.currency_fraction_digits(currency text)
returns integer
language sql
immutable
strict
parallel safe
as $$
  select case currency
    when 'PEN' then 2
    when 'COP' then 2
    when 'USD' then 2
    when 'CLP' then 0
    when 'MXN' then 2
  end
$$;

create or replace function public.normalize_tax_identifier(identifier text)
returns text
language sql
immutable
parallel safe
as $$
  select nullif(
    regexp_replace(upper(coalesce(identifier, '')), '[^0-9A-Z]', '', 'g'),
    ''
  )
$$;

create table public.country_packs (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  name text not null,
  default_currency text not null
    check (public.currency_fraction_digits(default_currency) is not null),
  default_locale text not null check (default_locale ~ '^[a-z]{2}-[A-Z]{2}$'),
  default_timezone text not null,
  tax_id_label text not null,
  tax_provider text not null,
  data_region text not null,
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (country_code, default_currency),
  unique (
    country_code,
    default_currency,
    default_timezone,
    data_region
  ),
  unique (country_code, tax_provider)
);

insert into public.country_packs
  (country_code, name, default_currency, default_locale, default_timezone, tax_id_label,
   tax_provider, data_region, enabled)
values
  ('PE', 'Perú', 'PEN', 'es-PE', 'America/Lima', 'RUC',
   'tax-pe-v1', 'south-america-west', true),
  ('CO', 'Colombia', 'COP', 'es-CO', 'America/Bogota', 'NIT',
   'tax-co-v1', 'south-america-west', false),
  ('EC', 'Ecuador', 'USD', 'es-EC', 'America/Guayaquil', 'RUC',
   'tax-ec-v1', 'south-america-west', false),
  ('CL', 'Chile', 'CLP', 'es-CL', 'America/Santiago', 'RUT',
   'tax-cl-v1', 'south-america-west', false),
  ('MX', 'México', 'MXN', 'es-MX', 'America/Mexico_City', 'RFC',
   'tax-mx-v1', 'north-america', false);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code text not null default 'PE'
    references public.country_packs(country_code),
  tax_id text not null,
  currency text not null default 'PEN'
    check (public.currency_fraction_digits(currency) is not null),
  timezone text not null default 'America/Lima',
  data_region text not null default 'south-america-west',
  retention_days integer not null default 2555 check (retention_days >= 365),
  quiet_hours_start time not null default '20:00',
  quiet_hours_end time not null default '08:00',
  created_at timestamptz not null default now(),
  unique (country_code, tax_id),
  unique (id, currency),
  unique (id, country_code),
  foreign key (country_code, currency)
    references public.country_packs(country_code, default_currency),
  foreign key (country_code, currency, timezone, data_region)
    references public.country_packs(
      country_code,
      default_currency,
      default_timezone,
      data_region
    )
);

create table public.whatsapp_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  phone_number_id text not null unique,
  display_phone text not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'disabled')),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null,
  role public.member_role not null default 'sales',
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  legal_name text not null,
  tax_id text,
  tax_id_normalized text generated always as (
    public.normalize_tax_identifier(tax_id)
  ) stored,
  contact_name text,
  phone text,
  email text,
  whatsapp_opt_in_at timestamptz,
  do_not_contact boolean not null default false,
  credit_limit numeric(18, 4) not null default 0,
  credit_currency text not null,
  risk public.risk_level not null default 'healthy',
  salesperson_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, tax_id),
  unique (organization_id, tax_id_normalized),
  unique (id, organization_id),
  unique (id, organization_id, credit_currency),
  check (tax_id is null or length(trim(tax_id)) between 1 and 100),
  check (public.currency_fraction_digits(credit_currency) is not null),
  check (credit_limit >= 0),
  check (
    credit_limit =
    round(credit_limit, public.currency_fraction_digits(credit_currency))
  ),
  foreign key (organization_id, credit_currency)
    references public.organizations(id, currency) on delete cascade
);

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  name text not null,
  phone text,
  email text,
  is_primary boolean not null default false,
  whatsapp_opt_in_at timestamptz,
  do_not_contact boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete cascade
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  number text not null,
  issued_at date not null,
  due_at date not null check (due_at >= issued_at),
  currency text not null,
  original_amount numeric(18, 4) not null,
  outstanding_amount numeric(18, 4) not null,
  status public.invoice_status not null default 'pending',
  source_kind text,
  source_provider text,
  source_external_id text,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, number),
  unique (organization_id, source_kind, source_provider, source_external_id),
  unique (id, organization_id),
  unique (id, organization_id, currency),
  check (public.currency_fraction_digits(currency) is not null),
  check (length(trim(number)) between 1 and 100),
  check (original_amount > 0),
  check (outstanding_amount >= 0),
  check (outstanding_amount <= original_amount),
  check (
    (
      source_kind is null
      and source_provider is null
      and source_external_id is null
    )
    or (
      source_kind is not null
      and source_provider is not null
      and source_external_id is not null
      and source_kind ~ '^[a-z][a-z0-9_-]{1,39}$'
      and length(trim(source_provider)) between 2 and 100
      and length(trim(source_external_id)) between 1 and 200
    )
  ),
  check (
    original_amount =
    round(original_amount, public.currency_fraction_digits(currency))
  ),
  check (
    outstanding_amount =
    round(outstanding_amount, public.currency_fraction_digits(currency))
  ),
  foreign key (client_id, organization_id, currency)
    references public.clients(id, organization_id, credit_currency)
    on delete restrict
);

create table public.payment_promises (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null,
  promised_for date not null,
  promised_amount numeric(18, 4) not null,
  currency text not null,
  note text,
  kept boolean,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (public.currency_fraction_digits(currency) is not null),
  check (promised_amount > 0),
  check (
    promised_amount =
    round(promised_amount, public.currency_fraction_digits(currency))
  ),
  foreign key (invoice_id, organization_id, currency)
    references public.invoices(id, organization_id, currency)
    on delete cascade
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null,
  idempotency_key text,
  currency text not null,
  amount numeric(18, 4) not null,
  paid_at timestamptz not null,
  method text not null,
  reference text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint payments_organization_idempotency_unique
    unique (organization_id, idempotency_key),
  unique (id, organization_id, currency),
  check (public.currency_fraction_digits(currency) is not null),
  check (amount > 0),
  check (
    amount = round(amount, public.currency_fraction_digits(currency))
  ),
  foreign key (invoice_id, organization_id, currency)
    references public.invoices(id, organization_id, currency)
    on delete restrict
);

create table public.credit_evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  requested_amount numeric(18, 4) not null,
  available_credit numeric(18, 4) not null,
  currency text not null,
  risk public.risk_level not null,
  decision text not null check (decision in ('approved', 'rejected', 'review')),
  rationale text not null,
  decided_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (public.currency_fraction_digits(currency) is not null),
  check (requested_amount > 0),
  check (available_credit >= 0),
  check (
    requested_amount =
    round(requested_amount, public.currency_fraction_digits(currency))
  ),
  check (
    available_credit =
    round(available_credit, public.currency_fraction_digits(currency))
  ),
  foreign key (client_id, organization_id, currency)
    references public.clients(id, organization_id, credit_currency)
    on delete restrict
);

create table public.message_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  invoice_id uuid references public.invoices(id) on delete set null,
  direction public.message_direction not null,
  channel text not null default 'whatsapp',
  provider_message_id text unique,
  idempotency_key text,
  request_hash text,
  template_name text,
  template_language text not null default 'es',
  body text,
  status public.message_status not null default 'queued',
  sent_at timestamptz,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  constraint message_events_organization_idempotency_unique
    unique (organization_id, idempotency_key)
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.api_clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null,
  name text not null check (length(trim(name)) between 3 and 100),
  environment text not null
    check (environment in ('sandbox', 'production')),
  contact_name text not null
    check (length(trim(contact_name)) between 3 and 100),
  contact_email text not null
    check (
      length(contact_email) between 3 and 254
      and contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    ),
  key_prefix text not null unique check (key_prefix ~ '^cc_live_[0-9a-f]{12}$'),
  scopes public.api_scope[] not null,
  requests_per_minute integer not null default 120
    check (requests_per_minute between 10 and 3000),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (actor_id, organization_id)
    references public.profiles(id, organization_id) on delete cascade,
  check (cardinality(scopes) between 1 and 4),
  check (
    scopes <@ array[
      'portfolio:read',
      'client-risks:read',
      'invoices:read',
      'clients:read'
    ]::public.api_scope[]
  ),
  check (public.api_scopes_are_unique(scopes)),
  check (expires_at > created_at),
  check (expires_at <= created_at + interval '366 days'),
  check (revoked_at is null or revoked_at >= created_at)
);

create table private.api_client_secrets (
  api_client_id uuid primary key
    references public.api_clients(id) on delete cascade,
  secret_hash bytea not null unique check (octet_length(secret_hash) = 32),
  rotated_at timestamptz not null default now()
);

create table private.api_request_buckets (
  api_client_id uuid not null
    references public.api_clients(id) on delete cascade,
  bucket_start timestamptz not null,
  shard smallint not null default 0 check (shard between 0 and 31),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (api_client_id, bucket_start, shard),
  check (bucket_start = date_trunc('minute', bucket_start))
);

create table public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key text not null,
  operation text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  locked_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  constraint idempotency_keys_organization_key_unique
    unique (organization_id, key)
);

create table public.outbox_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  aggregate_type text not null,
  aggregate_id uuid not null,
  event_type text not null,
  event_version integer not null default 1 check (event_version > 0),
  payload jsonb not null,
  occurred_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  published_at timestamptz,
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text
);

create table public.outbox_consumers (
  name text primary key,
  event_types text[] not null default array['*']::text[],
  enabled boolean not null default true,
  max_attempts integer not null default 10
    check (max_attempts between 1 and 100),
  created_at timestamptz not null default now()
);

insert into public.outbox_consumers (name, event_types)
values ('operational-metrics', array['*']::text[]);

create table public.outbox_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.outbox_events(id) on delete cascade,
  consumer_name text not null
    references public.outbox_consumers(name) on delete restrict,
  status public.outbox_delivery_status not null default 'pending',
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts >= 0),
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (event_id, consumer_name)
);

create table public.event_metrics_hourly (
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  bucket_at timestamptz not null,
  event_type text not null,
  event_version integer not null,
  event_count bigint not null default 0 check (event_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, bucket_at, event_type, event_version)
);

create table private.api_slo_windows (
  id uuid primary key default gen_random_uuid(),
  source text not null
    check (source ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  probe_country_code text not null
    references public.country_packs(country_code),
  deployment_region text not null
    check (deployment_region ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  resource text not null
    check (resource in ('portfolio', 'client-risks', 'invoices', 'clients')),
  authentication_type text not null
    check (authentication_type in ('jwt', 'api_key')),
  window_start timestamptz not null,
  window_end timestamptz not null,
  request_count bigint not null check (request_count > 0),
  success_count bigint not null check (success_count >= 0),
  rejected_count bigint not null check (rejected_count >= 0),
  server_error_count bigint not null check (server_error_count >= 0),
  timeout_count bigint not null check (timeout_count >= 0),
  p50_ms numeric(10, 2) not null check (p50_ms >= 0),
  p95_ms numeric(10, 2) not null check (p95_ms >= p50_ms),
  p99_ms numeric(10, 2) not null check (p99_ms >= p95_ms),
  evidence_url text not null
    check (
      length(evidence_url) between 6 and 1000
      and evidence_url ~ '^(https://|ci://)'
    ),
  observed_at timestamptz not null default clock_timestamp(),
  check (window_end > window_start),
  check (window_end <= window_start + interval '1 hour'),
  check (
    success_count + rejected_count + server_error_count + timeout_count
      = request_count
  ),
  check (p99_ms <= 60000),
  unique (
    source, probe_country_code, deployment_region, resource,
    authentication_type, window_start, window_end
  )
);

create table private.dr_drill_evidence (
  id uuid primary key default gen_random_uuid(),
  source text not null
    check (source ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  environment text not null
    check (environment in ('ci', 'staging', 'production')),
  data_region text not null
    check (data_region ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  recovery_mode text not null
    check (recovery_mode in ('logical_dump', 'pitr', 'regional_failover')),
  incident_at timestamptz not null,
  recovery_point_at timestamptz not null,
  recovery_started_at timestamptz not null,
  service_validated_at timestamptz not null,
  rto_seconds numeric(12, 3) generated always as (
    extract(epoch from (service_validated_at - incident_at))
  ) stored,
  rpo_seconds numeric(12, 3) generated always as (
    extract(epoch from (incident_at - recovery_point_at))
  ) stored,
  backup_encrypted boolean not null,
  integrity_verified boolean not null,
  isolation_verified boolean not null,
  application_smoke_verified boolean not null,
  dataset_organization_count bigint not null
    check (dataset_organization_count >= 0),
  dataset_invoice_count bigint not null
    check (dataset_invoice_count >= 0),
  evidence_url text not null
    check (
      length(evidence_url) between 6 and 1000
      and evidence_url ~ '^(https://|ci://)'
    ),
  observed_at timestamptz not null default clock_timestamp(),
  check (recovery_point_at <= incident_at),
  check (recovery_started_at >= incident_at),
  check (service_validated_at >= recovery_started_at),
  check (incident_at <= observed_at + interval '5 minutes'),
  check (service_validated_at <= observed_at + interval '5 minutes'),
  check (service_validated_at <= incident_at + interval '7 days'),
  check (recovery_point_at >= incident_at - interval '7 days'),
  unique (source, environment, data_region, recovery_mode, incident_at)
);

create table public.feature_flags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  key text not null,
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  unique nulls not distinct (organization_id, key)
);

insert into public.feature_flags (organization_id, key, enabled)
values
  (null, 'privacy_retention_v1', false),
  (null, 'tax_sync_v1', false),
  (null, 'bank_sync_v1', false);

create table public.retention_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  policy_version integer not null default 1 check (policy_version > 0),
  run_date date not null,
  cutoff_at timestamptz not null,
  status text not null default 'running'
    check (status in ('running', 'completed', 'failed')),
  clients_anonymized integer not null default 0
    check (clients_anonymized >= 0),
  contacts_deleted integer not null default 0
    check (contacts_deleted >= 0),
  messages_scrubbed integer not null default 0
    check (messages_scrubbed >= 0),
  payment_links_deleted integer not null default 0
    check (payment_links_deleted >= 0),
  idempotency_keys_deleted integer not null default 0
    check (idempotency_keys_deleted >= 0),
  tax_documents_deleted integer not null default 0
    check (tax_documents_deleted >= 0),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (organization_id, policy_version, run_date)
);

create table public.tax_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  country_code text not null,
  provider_key text not null,
  status text not null default 'disconnected'
    check (status in ('disconnected', 'active', 'error')),
  external_account_ref text,
  configured_at timestamptz,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id),
  unique (id, organization_id),
  foreign key (organization_id, country_code)
    references public.organizations(id, country_code) on delete cascade,
  foreign key (country_code, provider_key)
    references public.country_packs(country_code, tax_provider)
);

create table public.tax_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  idempotency_key text not null,
  request_hash text not null,
  date_from date not null,
  date_to date not null,
  status public.tax_sync_status not null default 'queued',
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts between 0 and 20),
  last_error text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint tax_sync_jobs_organization_idempotency_unique
    unique (organization_id, idempotency_key),
  unique (id, organization_id),
  check (date_to >= date_from),
  check (date_to - date_from <= 366),
  foreign key (connection_id, organization_id)
    references public.tax_connections(id, organization_id)
    on delete restrict
);

create table public.tax_documents_staging (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  job_id uuid not null,
  provider_key text not null,
  external_id text not null,
  client_tax_id text not null,
  client_tax_id_normalized text generated always as (
    public.normalize_tax_identifier(client_tax_id)
  ) stored,
  number text not null,
  issued_at date not null,
  due_at date not null,
  currency text not null,
  amount numeric(18, 4) not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'imported', 'rejected')),
  imported_invoice_id uuid,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider_key, external_id),
  check (length(trim(external_id)) between 1 and 200),
  check (length(trim(client_tax_id)) between 1 and 100),
  check (length(trim(number)) between 1 and 100),
  check (client_tax_id_normalized is not null),
  check (
    (
      status = 'pending'
      and imported_invoice_id is null
      and reviewed_at is null
      and rejection_reason is null
    )
    or (
      status = 'imported'
      and imported_invoice_id is not null
      and reviewed_at is not null
      and rejection_reason is null
    )
    or (
      status = 'rejected'
      and imported_invoice_id is null
      and reviewed_at is not null
      and length(trim(rejection_reason)) between 3 and 500
    )
  ),
  check (due_at >= issued_at),
  check (public.currency_fraction_digits(currency) is not null),
  check (amount > 0),
  check (amount = round(amount, public.currency_fraction_digits(currency))),
  foreign key (job_id, organization_id)
    references public.tax_sync_jobs(id, organization_id)
    on delete cascade,
  foreign key (imported_invoice_id, organization_id)
    references public.invoices(id, organization_id)
    on delete restrict
);

create table public.collection_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  offset_days integer not null,
  channel text not null check (channel in ('whatsapp', 'email', 'task')),
  template_name text,
  active boolean not null default true,
  require_human_approval boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.collection_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid references public.invoices(id) on delete cascade,
  assigned_to uuid references public.profiles(id) on delete set null,
  title text not null,
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high')),
  due_at timestamptz,
  completed_at timestamptz,
  outcome text,
  created_at timestamptz not null default now()
);

create table public.invoice_disputes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  reason text not null,
  status text not null default 'open'
    check (status in ('open', 'resolving', 'resolved')),
  assigned_to uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.bank_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  currency text not null,
  provider_key text not null,
  status text not null default 'disconnected'
    check (status in ('disconnected', 'active', 'error')),
  external_account_ref text,
  configured_at timestamptz,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id),
  unique (id, organization_id),
  unique (id, organization_id, provider_key, currency),
  check (provider_key ~ '^bank-[a-z0-9-]+-v[1-9][0-9]*$'),
  check (
    external_account_ref is null
    or length(trim(external_account_ref)) between 1 and 200
  ),
  foreign key (organization_id, currency)
    references public.organizations(id, currency) on delete cascade
);

create table public.bank_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  idempotency_key text not null,
  request_hash text not null,
  date_from date not null,
  date_to date not null,
  status public.bank_sync_status not null default 'queued',
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts between 0 and 20),
  last_error text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint bank_sync_jobs_organization_idempotency_unique
    unique (organization_id, idempotency_key),
  unique (id, organization_id),
  unique (id, organization_id, connection_id),
  check (request_hash ~ '^[0-9a-f]{64}$'),
  check (date_to >= date_from),
  check (date_to - date_from <= 366),
  foreign key (connection_id, organization_id)
    references public.bank_connections(id, organization_id)
    on delete restrict
);

create table public.bank_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  job_id uuid not null,
  connection_id uuid not null,
  provider_key text not null,
  external_id text not null,
  occurred_at timestamptz not null,
  amount numeric(18, 4) not null,
  currency text not null,
  direction text not null check (direction in ('credit', 'debit')),
  reference text not null default '',
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'reconciled', 'ignored')),
  matched_invoice_id uuid,
  reconciled_payment_id uuid,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  reconciled_at timestamptz,
  ignored_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider_key, external_id),
  check (length(trim(provider_key)) between 2 and 100),
  check (length(trim(external_id)) between 1 and 200),
  check (length(reference) <= 500),
  check (public.currency_fraction_digits(currency) is not null),
  check (amount > 0),
  check (
    amount = round(amount, public.currency_fraction_digits(currency))
  ),
  check (
    (
      status = 'pending'
      and matched_invoice_id is null
      and reconciled_payment_id is null
      and reviewed_at is null
      and reconciled_at is null
      and ignored_reason is null
    )
    or (
      status = 'reconciled'
      and matched_invoice_id is not null
      and reconciled_payment_id is not null
      and reviewed_at is not null
      and reconciled_at is not null
      and ignored_reason is null
    )
    or (
      status = 'ignored'
      and matched_invoice_id is null
      and reconciled_payment_id is null
      and reviewed_at is not null
      and reconciled_at is null
      and length(trim(ignored_reason)) between 3 and 500
    )
  ),
  foreign key (job_id, organization_id, connection_id)
    references public.bank_sync_jobs(id, organization_id, connection_id)
    on delete restrict,
  foreign key (connection_id, organization_id, provider_key, currency)
    references public.bank_connections(
      id,
      organization_id,
      provider_key,
      currency
    )
    on delete restrict,
  foreign key (matched_invoice_id, organization_id, currency)
    references public.invoices(id, organization_id, currency)
    on delete restrict,
  foreign key (reconciled_payment_id, organization_id, currency)
    references public.payments(id, organization_id, currency)
    on delete restrict
);

create table public.payment_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  plan text not null default 'trial'
    check (plan in ('trial', 'starter', 'growth', 'pro')),
  status text not null default 'trialing'
    check (status in ('trialing', 'active', 'past_due', 'cancelled')),
  provider_customer_id text,
  provider_subscription_id text,
  trial_ends_at timestamptz,
  current_period_ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.strategic_goals (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  target_value numeric(20, 2) not null check (target_value > 0),
  target_year integer not null check (target_year between 2026 and 2100),
  unit text not null,
  definition text not null,
  created_at timestamptz not null default now()
);

create table public.strategic_snapshots (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.strategic_goals(id) on delete cascade,
  value numeric(20, 2) not null check (value >= 0),
  measured_at date not null,
  evidence_url text,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (goal_id, measured_at)
);

insert into public.strategic_goals
  (key, label, target_value, target_year, unit, definition)
values
  ('subscribed_companies', 'Empresas suscritas', 2000, 2031, 'companies',
   'Organizaciones con una suscripción pagada y activa.'),
  ('managed_portfolio', 'Cartera anual gestionada', 1000000000, 2031, 'PEN',
   'Monto único de documentos por cobrar procesados durante doce meses.'),
  ('collection_time_reduction', 'Reducción del tiempo de cobro', 20, 2031, 'percent',
   'Reducción contra la línea base previa de cada cliente comparable.'),
  ('monthly_recurring_revenue', 'Ingresos recurrentes mensuales', 500000, 2031, 'PEN',
   'MRR de suscripciones activas neto de descuentos recurrentes.'),
  ('active_countries', 'Países activos', 5, 2031, 'countries',
   'Países con al menos diez empresas pagadoras.');

create index clients_organization_idx on public.clients (organization_id);
create index client_contacts_client_idx
  on public.client_contacts (organization_id, client_id);
create index invoices_client_idx on public.invoices (client_id);
create index invoices_collection_idx
  on public.invoices (organization_id, status, due_at);
create index invoices_workspace_open_idx
  on public.invoices (organization_id, due_at, id)
  include (
    client_id, number, issued_at, currency, original_amount,
    outstanding_amount, status
  )
  where deleted_at is null and status in ('pending', 'promised');
create index invoices_workspace_paid_idx
  on public.invoices (organization_id, updated_at desc, id)
  include (
    client_id, number, issued_at, due_at, currency, original_amount,
    outstanding_amount, status
  )
  where deleted_at is null and status = 'paid';
create index invoices_page_idx
  on public.invoices (organization_id, due_at, id)
  include (
    client_id, number, issued_at, currency, original_amount,
    outstanding_amount, status
  )
  where deleted_at is null and status <> 'cancelled';
create index invoices_number_search_idx
  on public.invoices using gin (lower(number) gin_trgm_ops)
  where deleted_at is null and status <> 'cancelled';
create index clients_name_search_idx
  on public.clients using gin (lower(legal_name) gin_trgm_ops)
  where deleted_at is null;
create index clients_page_idx
  on public.clients (organization_id, lower(legal_name), id)
  include (
    tax_id, contact_name, phone, credit_limit, credit_currency, risk
  )
  where deleted_at is null;
create index payments_summary_idx
  on public.payments (organization_id, invoice_id, paid_at desc)
  include (amount);
create index payments_recent_idx
  on public.payments (organization_id, paid_at desc)
  include (invoice_id, amount, currency, method, reference);
create index promises_due_idx
  on public.payment_promises (organization_id, promised_for);
create index promises_active_summary_idx
  on public.payment_promises (organization_id, invoice_id)
  include (promised_amount)
  where kept is null;
create index messages_client_idx
  on public.message_events (organization_id, client_id, created_at desc);
create index messages_queue_idx
  on public.message_events (available_at, created_at)
  where status in ('queued', 'failed');
create index collection_tasks_assignee_idx
  on public.collection_tasks (organization_id, assigned_to, completed_at, due_at);
create index disputes_status_idx
  on public.invoice_disputes (organization_id, status, created_at);
create index bank_movements_pending_idx
  on public.bank_movements (organization_id, status, occurred_at desc);
create index bank_sync_jobs_queue_idx
  on public.bank_sync_jobs (available_at, created_at)
  where status in ('queued', 'failed');
create index idempotency_expiration_idx
  on public.idempotency_keys (expires_at);
create index api_clients_organization_active_idx
  on public.api_clients (organization_id, created_at desc)
  where revoked_at is null;
create index api_request_buckets_expiration_idx
  on private.api_request_buckets (bucket_start);
create index outbox_pending_idx
  on public.outbox_events (available_at, occurred_at)
  where published_at is null;
create index outbox_deliveries_pending_idx
  on public.outbox_deliveries (consumer_name, available_at, created_at)
  where status in ('pending', 'failed');
create index event_metrics_hourly_bucket_idx
  on public.event_metrics_hourly (bucket_at, event_type);
create index api_slo_windows_evaluation_idx
  on private.api_slo_windows (window_end desc, probe_country_code, resource);
create index dr_drill_evidence_evaluation_idx
  on private.dr_drill_evidence (
    environment, data_region, incident_at desc
  );
create index feature_flags_organization_idx
  on public.feature_flags (organization_id, key);
create index retention_runs_organization_idx
  on public.retention_runs (organization_id, run_date desc);
create index tax_sync_jobs_queue_idx
  on public.tax_sync_jobs (available_at, created_at)
  where status in ('queued', 'failed');
create index tax_documents_staging_review_idx
  on public.tax_documents_staging (organization_id, status, created_at);
create index tax_documents_staging_client_idx
  on public.tax_documents_staging
    (organization_id, client_tax_id_normalized, status);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger clients_set_updated_at
before update on public.clients
for each row execute function public.set_updated_at();

create trigger invoices_set_updated_at
before update on public.invoices
for each row execute function public.set_updated_at();

create trigger tax_connections_set_updated_at
before update on public.tax_connections
for each row execute function public.set_updated_at();

create trigger tax_documents_staging_set_updated_at
before update on public.tax_documents_staging
for each row execute function public.set_updated_at();

create trigger bank_connections_set_updated_at
before update on public.bank_connections
for each row execute function public.set_updated_at();

create trigger bank_movements_set_updated_at
before update on public.bank_movements
for each row execute function public.set_updated_at();

create or replace function public.reject_immutable_record_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Los registros de % son inmutables.', tg_table_name;
end;
$$;

create trigger audit_events_are_immutable
before update or delete on public.audit_events
for each row execute function public.reject_immutable_record_mutation();

create trigger payments_are_immutable
before update or delete on public.payments
for each row execute function public.reject_immutable_record_mutation();

create or replace function private.protect_api_slo_window()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('cobraclaro.slo_retention', true) = 'enabled' then
    return old;
  end if;
  raise exception 'Las ventanas SLI son inmutables.';
end;
$$;

create trigger api_slo_windows_are_immutable
before update or delete on private.api_slo_windows
for each row execute function private.protect_api_slo_window();

create or replace function private.protect_dr_drill_evidence()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('cobraclaro.dr_retention', true) = 'enabled' then
    return old;
  end if;
  raise exception 'La evidencia de recuperación es inmutable.';
end;
$$;

create trigger dr_drill_evidence_is_immutable
before update or delete on private.dr_drill_evidence
for each row execute function private.protect_dr_drill_evidence();

create or replace function public.protect_terminal_bank_movement()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' or old.status <> 'pending' then
    raise exception 'Un movimiento bancario terminal es inmutable.';
  end if;
  return new;
end;
$$;

create trigger terminal_bank_movements_are_immutable
before update or delete on public.bank_movements
for each row execute function public.protect_terminal_bank_movement();

create or replace function public.apply_payment_to_invoice()
returns trigger
language plpgsql
as $$
declare
  current_balance numeric(18, 4);
  invoice_currency text;
begin
  select outstanding_amount, currency
  into current_balance, invoice_currency
  from public.invoices
  where id = new.invoice_id
    and organization_id = new.organization_id
  for update;

  if current_balance is null then
    raise exception 'La factura no pertenece a la organización.';
  end if;
  if new.amount > current_balance then
    raise exception 'El pago supera el saldo pendiente.';
  end if;
  if new.currency <> invoice_currency then
    raise exception 'La moneda del pago no coincide con la factura.';
  end if;

  update public.invoices
  set outstanding_amount = outstanding_amount - new.amount,
      status = case
        when outstanding_amount - new.amount = 0 then 'paid'::public.invoice_status
        else status
      end
  where id = new.invoice_id;
  return new;
end;
$$;

create trigger payments_apply_balance
before insert on public.payments
for each row execute function public.apply_payment_to_invoice();

create or replace function public.claim_outbox_events(
  worker_id text,
  batch_size integer default 100
)
returns setof public.outbox_events
language sql
security definer
set search_path = public
as $$
  update public.outbox_events
  set locked_at = now(),
      locked_by = worker_id,
      attempts = attempts + 1
  where id in (
    select id
    from public.outbox_events
    where published_at is null
      and attempts < 20
      and available_at <= now()
      and (locked_at is null or locked_at < now() - interval '5 minutes')
    order by occurred_at
    for update skip locked
    limit greatest(1, least(batch_size, 500))
  )
  returning *;
$$;

revoke all on function public.claim_outbox_events(text, integer)
from public, anon, authenticated;
grant execute on function public.claim_outbox_events(text, integer)
to service_role;

create or replace function public.claim_message_events(
  worker_id text,
  batch_size integer default 50
)
returns setof public.message_events
language sql
security definer
set search_path = public
as $$
  update public.message_events
  set locked_at = now(),
      locked_by = worker_id,
      attempts = attempts + 1
  where id in (
    select id
    from public.message_events
    where status in ('queued', 'failed')
      and attempts < 6
      and available_at <= now()
      and (locked_at is null or locked_at < now() - interval '5 minutes')
    order by available_at, created_at
    for update skip locked
    limit greatest(1, least(batch_size, 100))
  )
  returning *;
$$;

revoke all on function public.claim_message_events(text, integer)
from public, anon, authenticated;
grant execute on function public.claim_message_events(text, integer)
to service_role;

create or replace function public.fanout_outbox_events(
  worker_id text,
  batch_size integer default 100
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed_event public.outbox_events%rowtype;
  subscriber_count integer;
  processed_count integer := 0;
begin
  for claimed_event in
    select * from public.claim_outbox_events(worker_id, batch_size)
  loop
    insert into public.outbox_deliveries (event_id, consumer_name)
    select claimed_event.id, consumers.name
    from public.outbox_consumers as consumers
    where consumers.enabled
      and (
        '*' = any(consumers.event_types)
        or claimed_event.event_type = any(consumers.event_types)
      )
    on conflict (event_id, consumer_name) do nothing;

    select count(*) into subscriber_count
    from public.outbox_deliveries
    where event_id = claimed_event.id;

    if subscriber_count > 0 then
      update public.outbox_events
      set published_at = now(),
          locked_at = null,
          locked_by = null,
          last_error = null
      where id = claimed_event.id
        and locked_by = fanout_outbox_events.worker_id;
      processed_count := processed_count + 1;
    else
      update public.outbox_events
      set available_at = now() + interval '5 minutes',
          locked_at = null,
          locked_by = null,
          last_error = 'No hay consumidores activos para el evento.'
      where id = claimed_event.id
        and locked_by = fanout_outbox_events.worker_id;
    end if;
  end loop;
  return processed_count;
end;
$$;

create or replace function public.claim_outbox_deliveries(
  consumer_name text,
  worker_id text,
  batch_size integer default 100
)
returns setof public.outbox_deliveries
language sql
security definer
set search_path = public
as $$
  update public.outbox_deliveries
  set status = 'processing',
      locked_at = now(),
      locked_by = worker_id,
      attempts = attempts + 1
  where id in (
    select deliveries.id
    from public.outbox_deliveries as deliveries
    join public.outbox_consumers as consumers
      on consumers.name = deliveries.consumer_name
    where deliveries.consumer_name = claim_outbox_deliveries.consumer_name
      and consumers.enabled
      and deliveries.status in ('pending', 'failed')
      and deliveries.attempts < consumers.max_attempts
      and deliveries.available_at <= now()
      and (
        deliveries.locked_at is null
        or deliveries.locked_at < now() - interval '5 minutes'
      )
    order by deliveries.created_at
    for update of deliveries skip locked
    limit greatest(1, least(batch_size, 500))
  )
  returning *;
$$;

create or replace function public.complete_outbox_delivery(
  delivery_id uuid,
  worker_id text,
  succeeded boolean,
  error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  changed integer;
begin
  if succeeded then
    update public.outbox_deliveries
    set status = 'delivered',
        delivered_at = now(),
        locked_at = null,
        locked_by = null,
        last_error = null
    where id = complete_outbox_delivery.delivery_id
      and locked_by = complete_outbox_delivery.worker_id
      and status = 'processing';
  else
    update public.outbox_deliveries
    set status = 'failed',
        available_at = now() + (
          interval '1 second'
          * least(3600, 30 * power(2, greatest(0, attempts - 1)))
        ),
        locked_at = null,
        locked_by = null,
        last_error = left(coalesce(error_message, 'Error desconocido.'), 1000)
    where id = complete_outbox_delivery.delivery_id
      and locked_by = complete_outbox_delivery.worker_id
      and status = 'processing';
  end if;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create or replace function public.project_operational_metrics(
  worker_id text,
  batch_size integer default 500
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  delivery public.outbox_deliveries%rowtype;
  event public.outbox_events%rowtype;
  processed_count integer := 0;
begin
  for delivery in
    select * from public.claim_outbox_deliveries(
      'operational-metrics',
      worker_id,
      batch_size
    )
  loop
    begin
      select * into strict event
      from public.outbox_events
      where id = delivery.event_id;

      insert into public.event_metrics_hourly
        (organization_id, bucket_at, event_type, event_version, event_count)
      values
        (event.organization_id, date_trunc('hour', event.occurred_at),
         event.event_type, event.event_version, 1)
      on conflict (organization_id, bucket_at, event_type, event_version)
      do update
      set event_count = event_metrics_hourly.event_count + 1,
          updated_at = now();

      perform public.complete_outbox_delivery(
        delivery.id,
        worker_id,
        true,
        null
      );
      processed_count := processed_count + 1;
    exception when others then
      perform public.complete_outbox_delivery(
        delivery.id,
        worker_id,
        false,
        sqlerrm
      );
    end;
  end loop;
  return processed_count;
end;
$$;

create or replace function public.operational_health()
returns table (
  outbox_pending bigint,
  outbox_oldest_seconds numeric,
  deliveries_failed bigint,
  messages_pending bigint,
  messages_oldest_seconds numeric,
  messages_exhausted bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*) from public.outbox_events where published_at is null),
    coalesce((
      select extract(epoch from now() - min(occurred_at))
      from public.outbox_events where published_at is null
    ), 0),
    (select count(*) from public.outbox_deliveries where status = 'failed'),
    (select count(*) from public.message_events
      where status in ('queued', 'failed') and attempts < 6),
    coalesce((
      select extract(epoch from now() - min(created_at))
      from public.message_events
      where status in ('queued', 'failed') and attempts < 6
    ), 0),
    (select count(*) from public.message_events
      where status = 'failed' and attempts >= 6);
$$;

create or replace function public.record_api_slo_window(
  measurement_source text,
  measurement_country_code text,
  measurement_deployment_region text,
  requested_resource text,
  requested_authentication_type text,
  requested_window_start timestamptz,
  requested_window_end timestamptz,
  requested_request_count bigint,
  requested_success_count bigint,
  requested_rejected_count bigint,
  requested_server_error_count bigint,
  requested_timeout_count bigint,
  requested_p50_ms numeric,
  requested_p95_ms numeric,
  requested_p99_ms numeric,
  requested_evidence_url text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  measurement_id uuid := gen_random_uuid();
  existing private.api_slo_windows%rowtype;
  inserted_rows integer;
begin
  if requested_window_end > clock_timestamp() + interval '5 minutes'
     or requested_window_start < clock_timestamp() - interval '8 days' then
    raise exception 'La ventana SLI está fuera del rango de ingesta.';
  end if;

  insert into private.api_slo_windows (
    id, source, probe_country_code, deployment_region, resource,
    authentication_type, window_start, window_end, request_count,
    success_count, rejected_count, server_error_count, timeout_count,
    p50_ms, p95_ms, p99_ms, evidence_url
  )
  values (
    measurement_id, measurement_source, measurement_country_code,
    measurement_deployment_region,
    requested_resource, requested_authentication_type, requested_window_start,
    requested_window_end, requested_request_count, requested_success_count,
    requested_rejected_count, requested_server_error_count,
    requested_timeout_count, requested_p50_ms, requested_p95_ms,
    requested_p99_ms, requested_evidence_url
  )
  on conflict (
    source, probe_country_code, deployment_region, resource,
    authentication_type, window_start, window_end
  ) do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    select *
    into strict existing
    from private.api_slo_windows metric
    where metric.source = measurement_source
      and metric.probe_country_code = measurement_country_code
      and metric.deployment_region = measurement_deployment_region
      and metric.resource = requested_resource
      and metric.authentication_type = requested_authentication_type
      and metric.window_start = requested_window_start
      and metric.window_end = requested_window_end;
    if existing.request_count is distinct from requested_request_count
       or existing.success_count is distinct from requested_success_count
       or existing.rejected_count is distinct from requested_rejected_count
       or existing.server_error_count
         is distinct from requested_server_error_count
       or existing.timeout_count is distinct from requested_timeout_count
       or existing.p50_ms is distinct from requested_p50_ms
       or existing.p95_ms is distinct from requested_p95_ms
       or existing.p99_ms is distinct from requested_p99_ms
       or existing.evidence_url is distinct from requested_evidence_url then
      raise exception 'La identidad SLI ya existe con otra medición.';
    end if;
    return jsonb_build_object(
      'id', existing.id,
      'duplicate', true,
      'recordedAt', existing.observed_at
    );
  end if;

  return jsonb_build_object(
    'id', measurement_id,
    'duplicate', false,
    'recordedAt', clock_timestamp()
  );
end;
$$;

create or replace function public.evaluate_api_slo(
  as_of timestamptz default clock_timestamp(),
  lookback interval default interval '30 days'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  target_countries text[] := array['PE', 'CO', 'EC', 'CL', 'MX'];
  target_resources text[] := array[
    'portfolio', 'client-risks', 'invoices', 'clients'
  ];
  target_authentications text[] := array['jwt', 'api_key'];
  covered_countries text[];
  missing_countries text[];
  missing_series jsonb;
  stale_series jsonb;
  missing_series_count integer;
  stale_series_count integer;
  total_requests bigint;
  successful_requests bigint;
  rejected_requests bigint;
  bad_requests bigint;
  worst_p95 numeric;
  latest_window_end timestamptz;
  availability_percent numeric;
  rejection_percent numeric;
  error_budget_allowed numeric;
  error_budget_remaining numeric;
  error_budget_consumed_percent numeric;
  burn_rate numeric;
  evidence_fresh boolean;
  evaluation_status text;
begin
  if lookback < interval '1 hour' or lookback > interval '31 days' then
    raise exception 'La ventana de evaluación debe estar entre 1 hora y 31 días.';
  end if;

  select
    coalesce(sum(request_count), 0),
    coalesce(sum(success_count), 0),
    coalesce(sum(rejected_count), 0),
    coalesce(sum(server_error_count + timeout_count), 0),
    coalesce(max(p95_ms), 0),
    max(window_end),
    coalesce(array_agg(distinct probe_country_code), '{}'::text[])
  into
    total_requests, successful_requests, rejected_requests, bad_requests,
    worst_p95, latest_window_end, covered_countries
  from private.api_slo_windows
  where window_end > as_of - lookback
    and window_end <= as_of;

  select coalesce(array_agg(country_code order by country_code), '{}'::text[])
  into missing_countries
  from unnest(target_countries) country_code
  where not country_code = any(covered_countries);

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'countryCode', requirement.country_code,
          'resource', requirement.resource_name,
          'authenticationType', requirement.authentication_type
        )
        order by requirement.country_code, requirement.resource_name,
          requirement.authentication_type
      ),
      '[]'::jsonb
    ),
    count(*)
  into missing_series, missing_series_count
  from (
    select
      countries.country_code,
      resources.resource_name,
      authentications.authentication_type
    from unnest(target_countries) as countries(country_code)
    cross join unnest(target_resources) as resources(resource_name)
    cross join unnest(target_authentications)
      as authentications(authentication_type)
    where not exists (
      select 1
      from private.api_slo_windows metric
      where metric.probe_country_code = countries.country_code
        and metric.resource = resources.resource_name
        and metric.authentication_type = authentications.authentication_type
        and metric.window_end > as_of - lookback
        and metric.window_end <= as_of
    )
  ) requirement;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'countryCode', requirement.country_code,
          'resource', requirement.resource_name,
          'authenticationType', requirement.authentication_type
        )
        order by requirement.country_code, requirement.resource_name,
          requirement.authentication_type
      ),
      '[]'::jsonb
    ),
    count(*)
  into stale_series, stale_series_count
  from (
    select
      countries.country_code,
      resources.resource_name,
      authentications.authentication_type
    from unnest(target_countries) as countries(country_code)
    cross join unnest(target_resources) as resources(resource_name)
    cross join unnest(target_authentications)
      as authentications(authentication_type)
    where exists (
      select 1
      from private.api_slo_windows metric
      where metric.probe_country_code = countries.country_code
        and metric.resource = resources.resource_name
        and metric.authentication_type = authentications.authentication_type
        and metric.window_end > as_of - lookback
        and metric.window_end <= as_of
    )
    and not exists (
      select 1
      from private.api_slo_windows metric
      where metric.probe_country_code = countries.country_code
        and metric.resource = resources.resource_name
        and metric.authentication_type = authentications.authentication_type
        and metric.window_end > as_of - interval '2 hours'
        and metric.window_end <= as_of
    )
  ) requirement;

  availability_percent := case
    when total_requests = 0 then null
    else round(
      100 * (total_requests - bad_requests)::numeric / total_requests,
      5
    )
  end;
  rejection_percent := case
    when total_requests = 0 then null
    else round(100 * rejected_requests::numeric / total_requests, 5)
  end;
  error_budget_allowed := total_requests::numeric * 0.0005;
  error_budget_remaining := greatest(
    0,
    error_budget_allowed - bad_requests
  );
  error_budget_consumed_percent := case
    when error_budget_allowed = 0 then null
    else round(100 * bad_requests::numeric / error_budget_allowed, 2)
  end;
  burn_rate := case
    when error_budget_allowed = 0 then null
    else round(bad_requests::numeric / error_budget_allowed, 2)
  end;
  evidence_fresh := missing_series_count = 0 and stale_series_count = 0;
  evaluation_status := case
    when total_requests = 0
      or cardinality(missing_countries) > 0
      or missing_series_count > 0
      or stale_series_count > 0
      or not evidence_fresh
      then 'insufficient_evidence'
    when availability_percent < 99.95 or worst_p95 > 300
      then 'breached'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'windowStart', as_of - lookback,
    'windowEnd', as_of,
    'requestCount', total_requests,
    'successfulCount', successful_requests,
    'rejectedCount', rejected_requests,
    'badCount', bad_requests,
    'availabilityPercent', availability_percent,
    'availabilityTargetPercent', 99.95,
    'rejectionPercent', rejection_percent,
    'worstWindowP95Ms', worst_p95,
    'latencyTargetP95Ms', 300,
    'errorBudgetAllowed', error_budget_allowed,
    'errorBudgetRemaining', error_budget_remaining,
    'errorBudgetConsumedPercent', error_budget_consumed_percent,
    'burnRate', burn_rate,
    'countriesCovered', to_jsonb(covered_countries),
    'missingCountries', to_jsonb(missing_countries),
    'requiredSeriesCount',
      cardinality(target_countries)
      * cardinality(target_resources)
      * cardinality(target_authentications),
    'missingSeries', missing_series,
    'staleSeries', stale_series,
    'latestWindowEnd', latest_window_end,
    'evidenceFresh', evidence_fresh
  );
end;
$$;

create or replace function public.purge_api_slo_windows(
  before_time timestamptz default (clock_timestamp() - interval '400 days')
)
returns integer
language plpgsql
security definer
set search_path = private
as $$
declare
  deleted_rows integer;
begin
  perform set_config('cobraclaro.slo_retention', 'enabled', true);
  delete from private.api_slo_windows
  where window_end < before_time;
  get diagnostics deleted_rows = row_count;
  perform set_config('cobraclaro.slo_retention', 'disabled', true);
  return deleted_rows;
end;
$$;

create or replace function public.record_dr_drill_evidence(
  measurement_source text,
  requested_environment text,
  requested_data_region text,
  requested_recovery_mode text,
  requested_incident_at timestamptz,
  requested_recovery_point_at timestamptz,
  requested_recovery_started_at timestamptz,
  requested_service_validated_at timestamptz,
  requested_backup_encrypted boolean,
  requested_integrity_verified boolean,
  requested_isolation_verified boolean,
  requested_application_smoke_verified boolean,
  requested_dataset_organization_count bigint,
  requested_dataset_invoice_count bigint,
  requested_evidence_url text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  measurement_id uuid := gen_random_uuid();
  existing private.dr_drill_evidence%rowtype;
  recorded private.dr_drill_evidence%rowtype;
  inserted_rows integer;
  objectives_met boolean;
begin
  if requested_incident_at > clock_timestamp() + interval '5 minutes'
     or requested_incident_at < clock_timestamp() - interval '8 days' then
    raise exception 'El simulacro está fuera del rango de ingesta.';
  end if;
  if requested_service_validated_at > clock_timestamp() + interval '5 minutes'
     then
    raise exception 'La validación del servicio no puede ser futura.';
  end if;
  if not exists (
    select 1
    from public.country_packs
    where data_region = requested_data_region
  ) then
    raise exception 'La región de datos no pertenece al catálogo.';
  end if;

  insert into private.dr_drill_evidence (
    id, source, environment, data_region, recovery_mode, incident_at,
    recovery_point_at, recovery_started_at, service_validated_at,
    backup_encrypted, integrity_verified, isolation_verified,
    application_smoke_verified, dataset_organization_count,
    dataset_invoice_count, evidence_url
  )
  values (
    measurement_id, measurement_source, requested_environment,
    requested_data_region, requested_recovery_mode, requested_incident_at,
    requested_recovery_point_at, requested_recovery_started_at,
    requested_service_validated_at, requested_backup_encrypted,
    requested_integrity_verified, requested_isolation_verified,
    requested_application_smoke_verified,
    requested_dataset_organization_count, requested_dataset_invoice_count,
    requested_evidence_url
  )
  on conflict (
    source, environment, data_region, recovery_mode, incident_at
  ) do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    select *
    into strict existing
    from private.dr_drill_evidence evidence
    where evidence.source = measurement_source
      and evidence.environment = requested_environment
      and evidence.data_region = requested_data_region
      and evidence.recovery_mode = requested_recovery_mode
      and evidence.incident_at = requested_incident_at;
    if existing.recovery_point_at
         is distinct from requested_recovery_point_at
       or existing.recovery_started_at
         is distinct from requested_recovery_started_at
       or existing.service_validated_at
         is distinct from requested_service_validated_at
       or existing.backup_encrypted
         is distinct from requested_backup_encrypted
       or existing.integrity_verified
         is distinct from requested_integrity_verified
       or existing.isolation_verified
         is distinct from requested_isolation_verified
       or existing.application_smoke_verified
         is distinct from requested_application_smoke_verified
       or existing.dataset_organization_count
         is distinct from requested_dataset_organization_count
       or existing.dataset_invoice_count
         is distinct from requested_dataset_invoice_count
       or existing.evidence_url is distinct from requested_evidence_url then
      raise exception 'La identidad del simulacro ya tiene otra evidencia.';
    end if;
    recorded := existing;
  else
    select *
    into strict recorded
    from private.dr_drill_evidence
    where id = measurement_id;
  end if;

  objectives_met :=
    recorded.rto_seconds < 3600
    and recorded.rpo_seconds < 300
    and recorded.integrity_verified
    and recorded.isolation_verified
    and recorded.application_smoke_verified
    and (
      recorded.environment <> 'production'
      or (
        recorded.backup_encrypted
        and recorded.recovery_mode in ('pitr', 'regional_failover')
        and recorded.dataset_organization_count > 0
        and recorded.dataset_invoice_count > 0
      )
    );

  return jsonb_build_object(
    'id', recorded.id,
    'duplicate', inserted_rows = 0,
    'environment', recorded.environment,
    'dataRegion', recorded.data_region,
    'rtoSeconds', recorded.rto_seconds,
    'rpoSeconds', recorded.rpo_seconds,
    'objectivesMet', objectives_met,
    'recordedAt', recorded.observed_at
  );
end;
$$;

create or replace function public.evaluate_dr_readiness(
  requested_environment text default 'production',
  as_of timestamptz default clock_timestamp(),
  max_evidence_age interval default interval '100 days'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  required_regions text[] := array['south-america-west', 'north-america'];
  covered_regions text[];
  missing_regions text[];
  latest_evidence jsonb;
  evidence_count integer;
  passing_count integer;
  evaluation_status text;
begin
  if requested_environment not in ('ci', 'staging', 'production') then
    raise exception 'El entorno de recuperación no es válido.';
  end if;
  if max_evidence_age < interval '1 day'
     or max_evidence_age > interval '400 days' then
    raise exception 'La vigencia debe estar entre 1 y 400 días.';
  end if;

  select
    coalesce(array_agg(latest.data_region order by latest.data_region),
      '{}'::text[]),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', latest.id,
          'dataRegion', latest.data_region,
          'recoveryMode', latest.recovery_mode,
          'incidentAt', latest.incident_at,
          'rtoSeconds', latest.rto_seconds,
          'rpoSeconds', latest.rpo_seconds,
          'backupEncrypted', latest.backup_encrypted,
          'integrityVerified', latest.integrity_verified,
          'isolationVerified', latest.isolation_verified,
          'applicationSmokeVerified', latest.application_smoke_verified,
          'datasetOrganizationCount', latest.dataset_organization_count,
          'datasetInvoiceCount', latest.dataset_invoice_count,
          'evidenceUrl', latest.evidence_url,
          'objectivesMet', latest.objectives_met
        )
        order by latest.data_region
      ),
      '[]'::jsonb
    ),
    count(*),
    count(*) filter (where latest.objectives_met)
  into covered_regions, latest_evidence, evidence_count, passing_count
  from (
    select distinct on (evidence.data_region)
      evidence.*,
      (
        evidence.rto_seconds < 3600
        and evidence.rpo_seconds < 300
        and evidence.integrity_verified
        and evidence.isolation_verified
        and evidence.application_smoke_verified
        and (
          evidence.environment <> 'production'
          or (
            evidence.backup_encrypted
            and evidence.recovery_mode in ('pitr', 'regional_failover')
            and evidence.dataset_organization_count > 0
            and evidence.dataset_invoice_count > 0
          )
        )
      ) as objectives_met
    from private.dr_drill_evidence evidence
    where evidence.environment = requested_environment
      and evidence.incident_at > as_of - max_evidence_age
      and evidence.incident_at <= as_of
      and evidence.data_region = any(required_regions)
    order by evidence.data_region, evidence.incident_at desc
  ) latest;

  select coalesce(array_agg(region_name order by region_name), '{}'::text[])
  into missing_regions
  from unnest(required_regions) region_name
  where not region_name = any(covered_regions);

  evaluation_status := case
    when evidence_count < cardinality(required_regions)
      then 'insufficient_evidence'
    when passing_count < cardinality(required_regions)
      then 'breached'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'environment', requested_environment,
    'evaluatedAt', as_of,
    'maxEvidenceAgeSeconds', extract(epoch from max_evidence_age),
    'rtoTargetSeconds', 3600,
    'rpoTargetSeconds', 300,
    'requiredRegions', to_jsonb(required_regions),
    'coveredRegions', to_jsonb(covered_regions),
    'missingRegions', to_jsonb(missing_regions),
    'latestEvidence', latest_evidence
  );
end;
$$;

create or replace function public.purge_dr_drill_evidence(
  before_time timestamptz default (clock_timestamp() - interval '2555 days')
)
returns integer
language plpgsql
security definer
set search_path = private
as $$
declare
  deleted_rows integer;
begin
  perform set_config('cobraclaro.dr_retention', 'enabled', true);
  delete from private.dr_drill_evidence
  where incident_at < before_time;
  get diagnostics deleted_rows = row_count;
  perform set_config('cobraclaro.dr_retention', 'disabled', true);
  return deleted_rows;
end;
$$;

revoke all on function public.record_api_slo_window(
  text, text, text, text, text, timestamptz, timestamptz,
  bigint, bigint, bigint, bigint, bigint, numeric, numeric, numeric, text
) from public, anon, authenticated;
grant execute on function public.record_api_slo_window(
  text, text, text, text, text, timestamptz, timestamptz,
  bigint, bigint, bigint, bigint, bigint, numeric, numeric, numeric, text
) to service_role;
revoke all on function public.evaluate_api_slo(timestamptz, interval)
from public, anon, authenticated;
grant execute on function public.evaluate_api_slo(timestamptz, interval)
to service_role;
revoke all on function public.purge_api_slo_windows(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_api_slo_windows(timestamptz)
to service_role;
revoke all on function public.record_dr_drill_evidence(
  text, text, text, text, timestamptz, timestamptz, timestamptz, timestamptz,
  boolean, boolean, boolean, boolean, bigint, bigint, text
) from public, anon, authenticated;
grant execute on function public.record_dr_drill_evidence(
  text, text, text, text, timestamptz, timestamptz, timestamptz, timestamptz,
  boolean, boolean, boolean, boolean, bigint, bigint, text
) to service_role;
revoke all on function public.evaluate_dr_readiness(
  text, timestamptz, interval
) from public, anon, authenticated;
grant execute on function public.evaluate_dr_readiness(
  text, timestamptz, interval
) to service_role;
revoke all on function public.purge_dr_drill_evidence(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_dr_drill_evidence(timestamptz)
to service_role;

revoke all on function public.fanout_outbox_events(text, integer)
from public, anon, authenticated;
grant execute on function public.fanout_outbox_events(text, integer)
to service_role;
revoke all on function public.claim_outbox_deliveries(text, text, integer)
from public, anon, authenticated;
grant execute on function public.claim_outbox_deliveries(text, text, integer)
to service_role;
revoke all on function public.complete_outbox_delivery(
  uuid, text, boolean, text
) from public, anon, authenticated;
grant execute on function public.complete_outbox_delivery(
  uuid, text, boolean, text
) to service_role;
revoke all on function public.project_operational_metrics(text, integer)
from public, anon, authenticated;
grant execute on function public.project_operational_metrics(text, integer)
to service_role;
revoke all on function public.operational_health()
from public, anon, authenticated;
grant execute on function public.operational_health()
to service_role;

create or replace function public.feature_enabled(
  feature_key text,
  target_organization_id uuid,
  evaluated_at timestamptz default now()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select flags.enabled
    from public.feature_flags as flags
    where flags.key = feature_key
      and (
        flags.organization_id = target_organization_id
        or flags.organization_id is null
      )
      and (flags.starts_at is null or flags.starts_at <= evaluated_at)
      and (flags.ends_at is null or flags.ends_at > evaluated_at)
    order by (flags.organization_id is not null) desc
    limit 1
  ), false)
$$;

create or replace function public.apply_retention_policies(
  as_of timestamptz default now(),
  batch_size integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target record;
  run_id uuid;
  cutoff timestamptz;
  anonymized_count integer;
  contacts_count integer;
  messages_count integer;
  links_count integer;
  keys_count integer;
  tax_documents_count integer;
  processed_count integer := 0;
begin
  for target in
    select organizations.id, organizations.retention_days
    from public.organizations
    where public.feature_enabled(
      'privacy_retention_v1',
      organizations.id,
      as_of
    )
    order by organizations.id
    limit greatest(1, least(batch_size, 500))
  loop
    if not pg_try_advisory_xact_lock(
      hashtextextended('retention:' || target.id::text, 0)
    ) then
      continue;
    end if;

    cutoff := as_of - make_interval(days => target.retention_days);
    run_id := null;
    insert into public.retention_runs
      (organization_id, policy_version, run_date, cutoff_at, started_at)
    values
      (target.id, 1, (as_of at time zone 'UTC')::date, cutoff, as_of)
    on conflict (organization_id, policy_version, run_date) do nothing
    returning id into run_id;
    if run_id is null then
      continue;
    end if;

    with removed as (
      delete from public.client_contacts
      where organization_id = target.id
        and client_id in (
          select id
          from public.clients
          where organization_id = target.id
            and deleted_at is not null
            and deleted_at <= cutoff
        )
      returning 1
    )
    select count(*) into contacts_count from removed;

    with changed as (
      update public.clients
      set legal_name = 'Cliente anonimizado ' || left(id::text, 8),
          tax_id = null,
          contact_name = null,
          phone = null,
          email = null,
          whatsapp_opt_in_at = null,
          do_not_contact = true,
          salesperson_id = null,
          updated_at = as_of
      where organization_id = target.id
        and deleted_at is not null
        and deleted_at <= cutoff
        and (
          tax_id is not null
          or contact_name is not null
          or phone is not null
          or email is not null
          or whatsapp_opt_in_at is not null
        )
      returning 1
    )
    select count(*) into anonymized_count from changed;

    with changed as (
      update public.message_events
      set provider_message_id = null,
          idempotency_key = null,
          request_hash = null,
          body = null,
          last_error = null
      where organization_id = target.id
        and created_at <= cutoff
        and (
          provider_message_id is not null
          or idempotency_key is not null
          or request_hash is not null
          or body is not null
          or last_error is not null
        )
      returning 1
    )
    select count(*) into messages_count from changed;

    with removed as (
      delete from public.payment_links
      where organization_id = target.id
        and expires_at <= as_of
        and created_at <= cutoff
      returning 1
    )
    select count(*) into links_count from removed;

    with removed as (
      delete from public.idempotency_keys
      where organization_id = target.id
        and expires_at <= as_of
        and created_at <= cutoff
      returning 1
    )
    select count(*) into keys_count from removed;

    with removed as (
      delete from public.tax_documents_staging
      where organization_id = target.id
        and created_at <= cutoff
      returning 1
    )
    select count(*) into tax_documents_count from removed;

    update public.retention_runs
    set status = 'completed',
        clients_anonymized = anonymized_count,
        contacts_deleted = contacts_count,
        messages_scrubbed = messages_count,
        payment_links_deleted = links_count,
        idempotency_keys_deleted = keys_count,
        tax_documents_deleted = tax_documents_count,
        completed_at = clock_timestamp()
    where id = run_id;

    insert into public.audit_events
      (organization_id, entity_type, entity_id, action, metadata)
    values
      (target.id, 'retention_run', run_id, 'completed',
       jsonb_build_object(
         'policyVersion', 1,
         'cutoffAt', cutoff,
         'clientsAnonymized', anonymized_count,
         'contactsDeleted', contacts_count,
         'messagesScrubbed', messages_count,
         'paymentLinksDeleted', links_count,
         'idempotencyKeysDeleted', keys_count,
         'taxDocumentsDeleted', tax_documents_count
       ));
    processed_count := processed_count + 1;
  end loop;

  return jsonb_build_object(
    'processedOrganizations', processed_count,
    'asOf', as_of
  );
end;
$$;

revoke all on function public.feature_enabled(text, uuid, timestamptz)
from public, anon;
grant execute on function public.feature_enabled(text, uuid, timestamptz)
to authenticated, service_role;
revoke all on function public.apply_retention_policies(timestamptz, integer)
from public, anon, authenticated;
grant execute on function public.apply_retention_policies(timestamptz, integer)
to service_role;

create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.profiles where id = auth.uid()
$$;

create or replace function public.current_member_role()
returns public.member_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.portfolio_summary()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  organization_currency text;
  organization_today date;
  invoice_totals record;
  promise_totals record;
  recovered_total numeric(18, 4);
  collection_days integer;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;

  select currency, (now() at time zone timezone)::date
  into organization_currency, organization_today
  from public.organizations
  where id = current_org_id;

  select
    count(*) filter (
      where status in ('pending', 'promised')
    )::integer as open_count,
    coalesce(sum(outstanding_amount) filter (
      where status in ('pending', 'promised')
    ), 0) as portfolio,
    count(*) filter (
      where status in ('pending', 'promised')
        and due_at < organization_today
    )::integer as overdue_count,
    coalesce(sum(outstanding_amount) filter (
      where status in ('pending', 'promised')
        and due_at < organization_today
    ), 0) as overdue_amount
  into invoice_totals
  from public.invoices
  where organization_id = current_org_id
    and deleted_at is null;

  select
    count(*)::integer as active_count,
    coalesce(sum(p.promised_amount), 0) as active_amount
  into promise_totals
  from public.payment_promises p
  join public.invoices i
    on i.id = p.invoice_id
   and i.organization_id = p.organization_id
  where p.organization_id = current_org_id
    and p.kept is null
    and i.deleted_at is null
    and i.status in ('pending', 'promised');

  select coalesce(sum(amount), 0)
  into recovered_total
  from public.payments
  where organization_id = current_org_id;

  select coalesce(
    round(avg(greatest(0, paid.last_paid - i.issued_at))),
    0
  )::integer
  into collection_days
  from public.invoices i
  join (
    select invoice_id, max(paid_at)::date as last_paid
    from public.payments
    where organization_id = current_org_id
    group by invoice_id
  ) paid on paid.invoice_id = i.id
  where i.organization_id = current_org_id
    and i.deleted_at is null
    and i.status = 'paid';

  return jsonb_build_object(
    'currency', organization_currency,
    'openInvoiceCount', invoice_totals.open_count,
    'portfolio', invoice_totals.portfolio,
    'overdueInvoiceCount', invoice_totals.overdue_count,
    'overdueAmount', invoice_totals.overdue_amount,
    'recovered', recovered_total,
    'activePromiseCount', promise_totals.active_count,
    'activePromiseAmount', promise_totals.active_amount,
    'averageCollectionDays', collection_days,
    'computedAt', clock_timestamp()
  );
end;
$$;

revoke all on function public.portfolio_summary() from public, anon;
grant execute on function public.portfolio_summary() to authenticated;

create or replace function public.client_risk_summary()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  organization_today date;
  response jsonb;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;

  select (now() at time zone timezone)::date
  into organization_today
  from public.organizations
  where id = current_org_id;

  with client_financials as (
    select
      client.id,
      client.credit_limit,
      coalesce(sum(invoice.outstanding_amount), 0) as outstanding_amount,
      greatest(
        0,
        coalesce(
          max(organization_today - invoice.due_at) filter (
            where invoice.due_at < organization_today
          ),
          0
        )
      )::integer as worst_delay_days
    from public.clients client
    left join public.invoices invoice
      on invoice.organization_id = current_org_id
     and invoice.client_id = client.id
     and invoice.deleted_at is null
     and invoice.status in ('pending', 'promised')
    where client.organization_id = current_org_id
      and client.deleted_at is null
    group by client.id, client.credit_limit
  ),
  classified as (
    select case
      when worst_delay_days > 30
        or outstanding_amount >= credit_limit
        then 'critical'
      when worst_delay_days > 0
        or outstanding_amount * 10 >= credit_limit * 8
        then 'watch'
      else 'healthy'
    end as risk
    from client_financials
  )
  select jsonb_build_object(
    'totalClients', count(*),
    'healthyClients', count(*) filter (where risk = 'healthy'),
    'watchClients', count(*) filter (where risk = 'watch'),
    'criticalClients', count(*) filter (where risk = 'critical'),
    'computedAt', clock_timestamp()
  )
  into response
  from classified;

  return response;
end;
$$;

revoke all on function public.client_risk_summary() from public, anon;
grant execute on function public.client_risk_summary() to authenticated;

create or replace function public.search_invoice_page(
  search_text text default '',
  status_filter text default 'all',
  cursor_due_at date default null,
  cursor_id uuid default null,
  page_size integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  organization_today date;
  normalized_search text := lower(trim(coalesce(search_text, '')));
  normalized_tax_search text :=
    public.normalize_tax_identifier(search_text);
  response jsonb;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if status_filter not in ('all', 'pending', 'promised', 'paid', 'overdue') then
    raise exception 'El filtro de estado no es válido.';
  end if;
  if length(coalesce(search_text, '')) > 200 then
    raise exception 'La búsqueda no puede superar 200 caracteres.';
  end if;
  if page_size < 1 or page_size > 100 then
    raise exception 'El tamaño de página debe estar entre 1 y 100.';
  end if;
  if (cursor_due_at is null) <> (cursor_id is null) then
    raise exception 'El cursor está incompleto.';
  end if;

  select (now() at time zone timezone)::date
  into organization_today
  from public.organizations
  where id = current_org_id;

  with page_plus_one as materialized (
    select
      i.id,
      i.number,
      i.client_id,
      i.issued_at,
      i.due_at,
      i.original_amount,
      i.outstanding_amount,
      i.currency,
      i.status,
      c.legal_name,
      c.tax_id,
      c.contact_name,
      c.phone,
      c.credit_limit,
      c.credit_currency,
      c.risk
    from public.invoices i
    join public.clients c
      on c.id = i.client_id
     and c.organization_id = i.organization_id
    where i.organization_id = current_org_id
      and c.organization_id = current_org_id
      and i.deleted_at is null
      and c.deleted_at is null
      and i.status <> 'cancelled'
      and (
        cursor_due_at is null
        or (i.due_at, i.id) > (cursor_due_at, cursor_id)
      )
      and (
        status_filter = 'all'
        or i.status::text = status_filter
        or (
          status_filter = 'overdue'
          and i.status in ('pending', 'promised')
          and i.due_at < organization_today
        )
      )
      and (
        normalized_search = ''
        or position(normalized_search in lower(i.number)) > 0
        or position(normalized_search in lower(c.legal_name)) > 0
        or (
          normalized_tax_search is not null
          and position(
            normalized_tax_search in coalesce(c.tax_id_normalized, '')
          ) > 0
        )
      )
    order by due_at, id
    limit page_size + 1
  ),
  visible as materialized (
    select *
    from page_plus_one
    order by due_at, id
    limit page_size
  )
  select jsonb_build_object(
    'items',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', id,
          'number', number,
          'clientId', client_id,
          'issuedAt', issued_at,
          'dueAt', due_at,
          'amount', original_amount,
          'outstandingAmount', outstanding_amount,
          'currency', currency,
          'status', status,
          'client', jsonb_build_object(
            'id', client_id,
            'name', legal_name,
            'taxId', tax_id,
            'contactName', contact_name,
            'phone', phone,
            'creditLimit', credit_limit,
            'creditCurrency', credit_currency,
            'risk', risk
          )
        )
        order by due_at, id
      )
      from visible
    ), '[]'::jsonb),
    'totalCount', null,
    'hasMore', (select count(*) > page_size from page_plus_one),
    'nextCursor', case
      when (select count(*) > page_size from page_plus_one)
      then (
        select jsonb_build_object('dueAt', due_at, 'id', id)
        from visible
        order by due_at desc, id desc
        limit 1
      )
      else null
    end
  )
  into response;

  return response;
end;
$$;

revoke all on function public.search_invoice_page(
  text, text, date, uuid, integer
) from public, anon;
grant execute on function public.search_invoice_page(
  text, text, date, uuid, integer
) to authenticated;

create or replace function public.search_client_page(
  search_text text default '',
  cursor_name_key text default null,
  cursor_id uuid default null,
  page_size integer default 24
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  organization_today date;
  normalized_search text := lower(trim(coalesce(search_text, '')));
  normalized_tax_search text :=
    public.normalize_tax_identifier(search_text);
  response jsonb;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if length(coalesce(search_text, '')) > 200 then
    raise exception 'La búsqueda no puede superar 200 caracteres.';
  end if;
  if page_size < 1 or page_size > 100 then
    raise exception 'El tamaño de página debe estar entre 1 y 100.';
  end if;
  if (cursor_name_key is null) <> (cursor_id is null) then
    raise exception 'El cursor está incompleto.';
  end if;

  select (now() at time zone timezone)::date
  into organization_today
  from public.organizations
  where id = current_org_id;

  with page_plus_one as materialized (
    select
      c.id,
      c.legal_name,
      lower(c.legal_name) as name_key,
      c.tax_id,
      c.contact_name,
      c.phone,
      c.credit_limit,
      c.credit_currency
    from public.clients c
    where c.organization_id = current_org_id
      and c.deleted_at is null
      and (
        cursor_name_key is null
        or (lower(c.legal_name), c.id) > (cursor_name_key, cursor_id)
      )
      and (
        normalized_search = ''
        or position(normalized_search in lower(c.legal_name)) > 0
        or (
          normalized_tax_search is not null
          and position(
            normalized_tax_search in coalesce(c.tax_id_normalized, '')
          ) > 0
        )
      )
    order by lower(c.legal_name), c.id
    limit page_size + 1
  ),
  visible as materialized (
    select *
    from page_plus_one
    order by name_key, id
    limit page_size
  ),
  enriched as materialized (
    select
      visible.*,
      coalesce(financial.open_count, 0)::integer as open_count,
      coalesce(financial.overdue_count, 0)::integer as overdue_count,
      coalesce(financial.outstanding_amount, 0) as outstanding_amount,
      coalesce(financial.worst_delay_days, 0)::integer as worst_delay_days
    from visible
    left join lateral (
      select
        count(*)::integer as open_count,
        count(*) filter (
          where invoice.due_at < organization_today
        )::integer as overdue_count,
        coalesce(sum(invoice.outstanding_amount), 0) as outstanding_amount,
        greatest(
          0,
          coalesce(
            max(organization_today - invoice.due_at) filter (
              where invoice.due_at < organization_today
            ),
            0
          )
        )::integer as worst_delay_days
      from public.invoices invoice
      where invoice.organization_id = current_org_id
        and invoice.client_id = visible.id
        and invoice.deleted_at is null
        and invoice.status in ('pending', 'promised')
    ) financial on true
  )
  select jsonb_build_object(
    'items',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'client', jsonb_build_object(
            'id', id,
            'name', legal_name,
            'taxId', tax_id,
            'contactName', contact_name,
            'phone', phone,
            'creditLimit', credit_limit,
            'creditCurrency', credit_currency
          ),
          'outstandingAmount', outstanding_amount,
          'availableCredit', greatest(
            0,
            credit_limit - outstanding_amount
          ),
          'openInvoiceCount', open_count,
          'overdueInvoiceCount', overdue_count,
          'worstDelayDays', worst_delay_days,
          'risk', case
            when worst_delay_days > 30
              or outstanding_amount >= credit_limit
              then 'critical'
            when worst_delay_days > 0
              or outstanding_amount * 10 >= credit_limit * 8
              then 'watch'
            else 'healthy'
          end
        )
        order by name_key, id
      )
      from enriched
    ), '[]'::jsonb),
    'hasMore', (select count(*) > page_size from page_plus_one),
    'nextCursor', case
      when (select count(*) > page_size from page_plus_one)
      then (
        select jsonb_build_object('nameKey', name_key, 'id', id)
        from visible
        order by name_key desc, id desc
        limit 1
      )
      else null
    end
  )
  into response;

  return response;
end;
$$;

revoke all on function public.search_client_page(
  text, text, uuid, integer
) from public, anon;
grant execute on function public.search_client_page(
  text, text, uuid, integer
) to authenticated;

create or replace function public.create_api_client(
  client_name text,
  requested_scopes public.api_scope[],
  requested_requests_per_minute integer default 120,
  requested_expires_at timestamptz default (now() + interval '90 days'),
  requested_environment text default null,
  requested_contact_name text default null,
  requested_contact_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  api_client_id uuid := gen_random_uuid();
  normalized_name text := trim(client_name);
  normalized_contact_name text := trim(requested_contact_name);
  normalized_contact_email text := lower(trim(requested_contact_email));
  generated_prefix text;
  generated_key text;
  created_at_value timestamptz := clock_timestamp();
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden crear credenciales.';
  end if;
  if normalized_name is null
     or length(normalized_name) < 3
     or length(normalized_name) > 100 then
    raise exception 'El nombre debe contener entre 3 y 100 caracteres.';
  end if;
  if requested_environment is null
     or requested_environment not in ('sandbox', 'production') then
    raise exception 'El entorno del integrador no es válido.';
  end if;
  if normalized_contact_name is null
     or length(normalized_contact_name) < 3
     or length(normalized_contact_name) > 100 then
    raise exception 'El contacto debe contener entre 3 y 100 caracteres.';
  end if;
  if normalized_contact_email is null
     or length(normalized_contact_email) < 3
     or length(normalized_contact_email) > 254
     or normalized_contact_email
       !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'El correo del contacto no es válido.';
  end if;
  if requested_scopes is null
     or cardinality(requested_scopes) < 1
     or cardinality(requested_scopes) > 4
     or not public.api_scopes_are_unique(requested_scopes) then
    raise exception 'Los scopes solicitados no son válidos.';
  end if;
  if requested_requests_per_minute is null
     or requested_requests_per_minute < 10
     or requested_requests_per_minute > 3000 then
    raise exception 'La cuota debe estar entre 10 y 3000 solicitudes por minuto.';
  end if;
  if requested_expires_at is null
     or requested_expires_at <= created_at_value
     or requested_expires_at > created_at_value + interval '366 days' then
    raise exception 'La expiración debe estar entre ahora y 366 días.';
  end if;

  perform pg_advisory_xact_lock(hashtext(current_org_id::text));
  if (
    select count(*) >= 20
    from public.api_clients
    where organization_id = current_org_id
      and revoked_at is null
      and expires_at > created_at_value
  ) then
    raise exception 'La organización alcanzó el límite de credenciales activas.';
  end if;

  generated_prefix := 'cc_live_' || encode(gen_random_bytes(6), 'hex');
  generated_key :=
    generated_prefix || '_' || encode(gen_random_bytes(32), 'hex');

  insert into public.api_clients (
    id, organization_id, actor_id, name, environment, contact_name,
    contact_email, key_prefix, scopes,
    requests_per_minute, expires_at, created_by, created_at, updated_at
  )
  values (
    api_client_id, current_org_id, current_actor_id, normalized_name,
    requested_environment, normalized_contact_name, normalized_contact_email,
    generated_prefix, requested_scopes, requested_requests_per_minute,
    requested_expires_at, current_actor_id, created_at_value, created_at_value
  );
  insert into private.api_client_secrets (api_client_id, secret_hash, rotated_at)
  values (api_client_id, digest(generated_key, 'sha256'), created_at_value);
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  )
  values (
    current_org_id, current_actor_id, 'api_client', api_client_id, 'created',
    jsonb_build_object(
      'name', normalized_name,
      'environment', requested_environment,
      'contactConfigured', true,
      'keyPrefix', generated_prefix,
      'environment', requested_environment,
      'scopes', to_jsonb(requested_scopes),
      'requestsPerMinute', requested_requests_per_minute,
      'expiresAt', requested_expires_at
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  )
  values (
    current_org_id, 'api_client', api_client_id, 'api_client.created', 1,
    jsonb_build_object(
      'keyPrefix', generated_prefix,
      'scopes', to_jsonb(requested_scopes),
      'expiresAt', requested_expires_at
    )
  );

  return jsonb_build_object(
    'id', api_client_id,
    'name', normalized_name,
    'environment', requested_environment,
    'contactName', normalized_contact_name,
    'contactEmail', normalized_contact_email,
    'keyPrefix', generated_prefix,
    'apiKey', generated_key,
    'scopes', to_jsonb(requested_scopes),
    'requestsPerMinute', requested_requests_per_minute,
    'expiresAt', requested_expires_at,
    'createdAt', created_at_value
  );
end;
$$;

create or replace function public.rotate_api_client(
  requested_api_client_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  existing_client public.api_clients%rowtype;
  generated_prefix text;
  generated_key text;
  rotated_at_value timestamptz := clock_timestamp();
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden rotar credenciales.';
  end if;

  select *
  into existing_client
  from public.api_clients
  where id = requested_api_client_id
    and organization_id = current_org_id
  for update;
  if not found then
    raise exception 'La credencial no existe.';
  end if;
  if existing_client.revoked_at is not null
     or existing_client.expires_at <= rotated_at_value then
    raise exception 'La credencial no está activa.';
  end if;

  generated_prefix := 'cc_live_' || encode(gen_random_bytes(6), 'hex');
  generated_key :=
    generated_prefix || '_' || encode(gen_random_bytes(32), 'hex');
  update public.api_clients
  set key_prefix = generated_prefix,
      updated_at = rotated_at_value
  where id = requested_api_client_id;
  update private.api_client_secrets
  set secret_hash = digest(generated_key, 'sha256'),
      rotated_at = rotated_at_value
  where api_client_id = requested_api_client_id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  )
  values (
    current_org_id, current_actor_id, 'api_client', requested_api_client_id,
    'rotated', jsonb_build_object('keyPrefix', generated_prefix)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  )
  values (
    current_org_id, 'api_client', requested_api_client_id,
    'api_client.rotated', 1,
    jsonb_build_object('keyPrefix', generated_prefix)
  );

  return jsonb_build_object(
    'id', requested_api_client_id,
    'keyPrefix', generated_prefix,
    'apiKey', generated_key,
    'rotatedAt', rotated_at_value
  );
end;
$$;

create or replace function public.revoke_api_client(
  requested_api_client_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  revoked_at_value timestamptz := clock_timestamp();
  affected_rows integer;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden revocar credenciales.';
  end if;

  update public.api_clients
  set revoked_at = revoked_at_value,
      updated_at = revoked_at_value
  where id = requested_api_client_id
    and organization_id = current_org_id
    and revoked_at is null;
  get diagnostics affected_rows = row_count;
  if affected_rows = 0 and not exists (
    select 1
    from public.api_clients
    where id = requested_api_client_id
      and organization_id = current_org_id
  ) then
    raise exception 'La credencial no existe.';
  end if;

  if affected_rows > 0 then
    insert into public.audit_events (
      organization_id, actor_id, entity_type, entity_id, action, metadata
    )
    values (
      current_org_id, current_actor_id, 'api_client',
      requested_api_client_id, 'revoked', '{}'::jsonb
    );
    insert into public.outbox_events (
      organization_id, aggregate_type, aggregate_id, event_type,
      event_version, payload
    )
    values (
      current_org_id, 'api_client', requested_api_client_id,
      'api_client.revoked', 1, '{}'::jsonb
    );
  end if;

  return jsonb_build_object(
    'id', requested_api_client_id,
    'revoked', true,
    'alreadyRevoked', affected_rows = 0,
    'revokedAt', (
      select revoked_at
      from public.api_clients
      where id = requested_api_client_id
    )
  );
end;
$$;

create or replace function public.authorize_read_api_request(
  key_hash_hex text,
  requested_resource text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  api_client record;
  required_scope public.api_scope;
  bucket_start_value timestamptz :=
    date_trunc('minute', clock_timestamp());
  selected_shard smallint;
  initialized_shards integer;
  quota_attempt integer;
  used_requests integer;
begin
  if key_hash_hex !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'unauthorized');
  end if;
  select
    client.id,
    client.organization_id,
    client.actor_id,
    client.scopes,
    client.requests_per_minute,
    client.expires_at,
    client.revoked_at
  into api_client
  from public.api_clients client
  join private.api_client_secrets secret
    on secret.api_client_id = client.id
  join public.profiles actor
    on actor.id = client.actor_id
   and actor.organization_id = client.organization_id
  where secret.secret_hash = decode(key_hash_hex, 'hex');

  if not found
     or api_client.revoked_at is not null
     or api_client.expires_at <= clock_timestamp() then
    return jsonb_build_object('status', 'unauthorized');
  end if;

  required_scope := case requested_resource
    when 'portfolio' then 'portfolio:read'::public.api_scope
    when 'client-risks' then 'client-risks:read'::public.api_scope
    when 'invoices' then 'invoices:read'::public.api_scope
    when 'clients' then 'clients:read'::public.api_scope
    else null
  end;
  if required_scope is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not required_scope = any(api_client.scopes) then
    return jsonb_build_object(
      'status', 'forbidden',
      'apiClientId', api_client.id
    );
  end if;

  insert into private.api_request_buckets (
    api_client_id, bucket_start, shard, request_count
  )
  select api_client.id, bucket_start_value, shard, 0
  from generate_series(0, 31) as shard
  on conflict (api_client_id, bucket_start, shard) do nothing;
  get diagnostics initialized_shards = row_count;

  if initialized_shards > 0 then
    update public.api_clients
    set last_used_at = clock_timestamp()
    where id = api_client.id;
  end if;

  for quota_attempt in 1..50 loop
    selected_shard := null;
    select bucket.shard
    into selected_shard
    from private.api_request_buckets bucket
    where bucket.api_client_id = api_client.id
      and bucket.bucket_start = bucket_start_value
      and bucket.request_count < (
        api_client.requests_per_minute / 32
        + case
            when bucket.shard < api_client.requests_per_minute % 32 then 1
            else 0
          end
      )
    order by bucket.request_count, bucket.shard
    for update skip locked
    limit 1;
    exit when selected_shard is not null;

    select coalesce(sum(bucket.request_count), 0)
    into used_requests
    from private.api_request_buckets bucket
    where bucket.api_client_id = api_client.id
      and bucket.bucket_start = bucket_start_value;
    exit when used_requests >= api_client.requests_per_minute;
    perform pg_sleep(0.002);
  end loop;

  if selected_shard is not null then
    update private.api_request_buckets
    set request_count = request_count + 1
    where api_client_id = api_client.id
      and bucket_start = bucket_start_value
      and shard = selected_shard;
  end if;
  select coalesce(sum(bucket.request_count), 0)
  into used_requests
  from private.api_request_buckets bucket
  where bucket.api_client_id = api_client.id
    and bucket.bucket_start = bucket_start_value;

  if selected_shard is null then
    return jsonb_build_object(
      'status', 'rate_limited',
      'apiClientId', api_client.id,
      'rateLimit', jsonb_build_object(
        'limit', api_client.requests_per_minute,
        'remaining', 0,
        'resetAt', bucket_start_value + interval '1 minute'
      )
    );
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'apiClientId', api_client.id,
    'rateLimit', jsonb_build_object(
      'limit', api_client.requests_per_minute,
      'remaining', api_client.requests_per_minute - used_requests,
      'resetAt', bucket_start_value + interval '1 minute'
    )
  );
end;
$$;

create or replace function public.execute_authorized_read_api_request(
  requested_api_client_id uuid,
  requested_resource text,
  request_args jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  api_client record;
  required_scope public.api_scope;
  response_data jsonb;
begin
  select
    client.id,
    client.actor_id,
    client.scopes
  into api_client
  from public.api_clients client
  join public.profiles actor
    on actor.id = client.actor_id
   and actor.organization_id = client.organization_id
  where client.id = requested_api_client_id
    and client.revoked_at is null
    and client.expires_at > clock_timestamp();
  if not found then
    return jsonb_build_object('status', 'unauthorized');
  end if;

  required_scope := case requested_resource
    when 'portfolio' then 'portfolio:read'::public.api_scope
    when 'client-risks' then 'client-risks:read'::public.api_scope
    when 'invoices' then 'invoices:read'::public.api_scope
    when 'clients' then 'clients:read'::public.api_scope
    else null
  end;
  if required_scope is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not required_scope = any(api_client.scopes) then
    return jsonb_build_object('status', 'forbidden');
  end if;

  perform set_config('request.jwt.claim.sub', api_client.actor_id::text, true);
  response_data := case requested_resource
    when 'portfolio' then public.portfolio_summary()
    when 'client-risks' then public.client_risk_summary()
    when 'invoices' then public.search_invoice_page(
      coalesce(request_args ->> 'search_text', ''),
      coalesce(request_args ->> 'status_filter', 'all'),
      (request_args ->> 'cursor_due_at')::date,
      (request_args ->> 'cursor_id')::uuid,
      coalesce((request_args ->> 'page_size')::integer, 50)
    )
    when 'clients' then public.search_client_page(
      coalesce(request_args ->> 'search_text', ''),
      request_args ->> 'cursor_name_key',
      (request_args ->> 'cursor_id')::uuid,
      coalesce((request_args ->> 'page_size')::integer, 24)
    )
  end;

  return jsonb_build_object(
    'status', 'ok',
    'data', response_data
  );
end;
$$;

create or replace function public.execute_read_api_request(
  key_hash_hex text,
  requested_resource text,
  request_args jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  authorization_result jsonb;
  execution jsonb;
begin
  authorization_result := public.authorize_read_api_request(
    key_hash_hex,
    requested_resource
  );
  if authorization_result ->> 'status' <> 'ok' then
    return authorization_result;
  end if;
  execution := public.execute_authorized_read_api_request(
    (authorization_result ->> 'apiClientId')::uuid,
    requested_resource,
    request_args
  );
  if execution ->> 'status' <> 'ok' then
    return execution;
  end if;
  return authorization_result
    || jsonb_build_object('data', execution -> 'data');
end;
$$;

create or replace function public.purge_api_request_buckets(
  before_time timestamptz default (clock_timestamp() - interval '2 hours')
)
returns integer
language plpgsql
security definer
set search_path = private
as $$
declare
  deleted_rows integer;
begin
  delete from private.api_request_buckets
  where bucket_start < before_time;
  get diagnostics deleted_rows = row_count;
  return deleted_rows;
end;
$$;

revoke all on function public.create_api_client(
  text, public.api_scope[], integer, timestamptz, text, text, text
) from public, anon;
grant execute on function public.create_api_client(
  text, public.api_scope[], integer, timestamptz, text, text, text
) to authenticated;
revoke all on function public.rotate_api_client(uuid) from public, anon;
grant execute on function public.rotate_api_client(uuid) to authenticated;
revoke all on function public.revoke_api_client(uuid) from public, anon;
grant execute on function public.revoke_api_client(uuid) to authenticated;
revoke all on function public.authorize_read_api_request(
  text, text
) from public, anon, authenticated;
grant execute on function public.authorize_read_api_request(
  text, text
) to service_role;
revoke all on function public.execute_authorized_read_api_request(
  uuid, text, jsonb
) from public, anon, authenticated;
grant execute on function public.execute_authorized_read_api_request(
  uuid, text, jsonb
) to service_role;
revoke all on function public.execute_read_api_request(
  text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.execute_read_api_request(
  text, text, jsonb
) to service_role;
revoke all on function public.purge_api_request_buckets(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_api_request_buckets(timestamptz)
to service_role;

create or replace function public.workspace_client_window(
  required_client_ids uuid[] default '{}'::uuid[],
  required_tax_ids text[] default '{}'::text[],
  base_limit integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  response jsonb;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if base_limit < 1 or base_limit > 200 then
    raise exception 'El límite base debe estar entre 1 y 200.';
  end if;
  if cardinality(required_client_ids) > 1000
    or cardinality(required_tax_ids) > 200
  then
    raise exception 'La ventana de clientes excede el tamaño permitido.';
  end if;

  with normalized_tax_ids as (
    select public.normalize_tax_identifier(identifier) as value
    from unnest(required_tax_ids) identifier
    where public.normalize_tax_identifier(identifier) is not null
  ),
  selected as (
    (
      select c.*
      from public.clients c
      where c.organization_id = current_org_id
        and c.deleted_at is null
      order by lower(c.legal_name), c.id
      limit base_limit
    )
    union
    select c.*
    from public.clients c
    where c.organization_id = current_org_id
      and c.deleted_at is null
      and c.id = any(required_client_ids)
    union
    select c.*
    from public.clients c
    where c.organization_id = current_org_id
      and c.deleted_at is null
      and c.tax_id_normalized in (select value from normalized_tax_ids)
  )
  select jsonb_build_object(
    'items',
    coalesce(jsonb_agg(
      jsonb_build_object(
        'id', id,
        'name', legal_name,
        'taxId', tax_id,
        'contactName', contact_name,
        'phone', phone,
        'creditLimit', credit_limit,
        'creditCurrency', credit_currency,
        'risk', risk
      )
      order by lower(legal_name), id
    ), '[]'::jsonb)
  )
  into response
  from selected;

  return response;
end;
$$;

revoke all on function public.workspace_client_window(
  uuid[], text[], integer
) from public, anon;
grant execute on function public.workspace_client_window(
  uuid[], text[], integer
) to authenticated;

create or replace function public.enqueue_tax_sync(
  date_from date,
  date_to date,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  connection public.tax_connections%rowtype;
  job public.tax_sync_jobs%rowtype;
  request_hash text;
  event_id uuid := gen_random_uuid();
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede sincronizar documentos tributarios.';
  end if;
  if not public.feature_enabled('tax_sync_v1', current_org_id, now()) then
    raise exception 'La sincronización tributaria no está habilitada.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if date_from is null or date_to is null
     or date_to < date_from or date_to - date_from > 366 then
    raise exception 'El periodo tributario es inválido.';
  end if;

  select * into connection
  from public.tax_connections
  where organization_id = current_org_id
    and status = 'active';
  if connection.id is null then
    raise exception 'No existe una conexión tributaria activa.';
  end if;

  request_hash := encode(
    digest(
      concat_ws(
        '|',
        connection.provider_key,
        date_from::text,
        date_to::text
      ),
      'sha256'
    ),
    'hex'
  );

  insert into public.tax_sync_jobs
    (organization_id, connection_id, idempotency_key, request_hash,
     date_from, date_to, created_by)
  values
    (current_org_id, connection.id, idempotency_key, request_hash,
     date_from, date_to, current_actor_id)
  on conflict on constraint tax_sync_jobs_organization_idempotency_unique
  do nothing
  returning * into job;

  if job.id is null then
    select * into job
    from public.tax_sync_jobs
    where organization_id = current_org_id
      and tax_sync_jobs.idempotency_key = enqueue_tax_sync.idempotency_key;
    if job.request_hash <> request_hash then
      raise exception 'La clave idempotente fue usada con otra solicitud.';
    end if;
    return jsonb_build_object(
      'jobId', job.id,
      'status', job.status,
      'duplicate', true
    );
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'tax_sync', job.id, 'queued',
     jsonb_build_object(
       'provider', connection.provider_key,
       'dateFrom', date_from,
       'dateTo', date_to
     ));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'tax_sync', job.id, 'tax-sync.queued', 1,
     jsonb_build_object(
       'provider', connection.provider_key,
       'dateFrom', date_from,
       'dateTo', date_to
     ));

  return jsonb_build_object(
    'jobId', job.id,
    'status', job.status,
    'duplicate', false
  );
end;
$$;

create or replace function public.claim_tax_sync_jobs(
  worker_id text,
  batch_size integer default 10
)
returns table (
  job_id uuid,
  organization_id uuid,
  provider_key text,
  currency text,
  date_from date,
  date_to date
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select jobs.id
    from public.tax_sync_jobs as jobs
    where jobs.status in ('queued', 'failed')
      and jobs.attempts < 6
      and jobs.available_at <= now()
      and (
        jobs.locked_at is null
        or jobs.locked_at < now() - interval '15 minutes'
      )
    order by jobs.created_at
    for update skip locked
    limit greatest(1, least(batch_size, 100))
  )
  update public.tax_sync_jobs as jobs
  set status = 'processing',
      locked_at = now(),
      locked_by = worker_id,
      attempts = jobs.attempts + 1
  from
    candidates,
    public.tax_connections as connections,
    public.organizations
  where jobs.id = candidates.id
    and connections.id = jobs.connection_id
    and organizations.id = jobs.organization_id
  returning
    jobs.id,
    jobs.organization_id,
    connections.provider_key,
    organizations.currency,
    jobs.date_from,
    jobs.date_to
$$;

create or replace function public.complete_tax_sync_job(
  job_id uuid,
  worker_id text,
  success boolean,
  documents jsonb default '[]'::jsonb,
  error text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  job public.tax_sync_jobs%rowtype;
  provider text;
  organization_currency text;
  item jsonb;
  imported_count integer := 0;
  event_id uuid := gen_random_uuid();
begin
  select * into job
  from public.tax_sync_jobs as jobs
  where jobs.id = complete_tax_sync_job.job_id
    and jobs.status = 'processing'
    and jobs.locked_by = complete_tax_sync_job.worker_id
  for update;
  if job.id is null then return false; end if;
  select connections.provider_key, organizations.currency
  into provider, organization_currency
  from public.tax_connections as connections
  join public.organizations
    on organizations.id = connections.organization_id
  where connections.id = job.connection_id;

  if not success then
    update public.tax_sync_jobs
    set status = 'failed',
        available_at = now() +
          make_interval(secs => least(3600, (30 * power(2, attempts))::integer)),
        locked_at = null,
        locked_by = null,
        last_error = left(coalesce(error, 'Error tributario.'), 500)
    where id = job.id;
    update public.tax_connections
    set status = case when job.attempts >= 6 then 'error' else status end,
        last_error = left(coalesce(error, 'Error tributario.'), 500)
    where id = job.connection_id;
    return true;
  end if;

  if jsonb_typeof(documents) <> 'array'
     or jsonb_array_length(documents) > 5000 then
    raise exception 'La respuesta tributaria no es un lote válido.';
  end if;

  for item in select value from jsonb_array_elements(documents)
  loop
    if coalesce(item->>'externalId', '') = ''
       or coalesce(item->>'clientTaxId', '') = ''
       or coalesce(item->>'number', '') = ''
       or (item->>'issuedAt') is null
       or (item->>'dueAt') is null
       or (item->>'currency') is null
       or (item->>'amount') is null then
      raise exception 'El proveedor entregó un documento incompleto.';
    end if;
    if item->>'currency' <> organization_currency then
      raise exception 'El proveedor entregó una moneda incompatible.';
    end if;

    insert into public.tax_documents_staging
      (organization_id, job_id, provider_key, external_id, client_tax_id,
       number, issued_at, due_at, currency, amount, payload_hash)
    values
      (job.organization_id, job.id, provider, item->>'externalId',
       item->>'clientTaxId', item->>'number', (item->>'issuedAt')::date,
       (item->>'dueAt')::date, item->>'currency',
       (item->>'amount')::numeric,
       encode(digest(item::text, 'sha256'), 'hex'))
    on conflict (organization_id, provider_key, external_id)
    do update set
      job_id = excluded.job_id,
      client_tax_id = excluded.client_tax_id,
      number = excluded.number,
      issued_at = excluded.issued_at,
      due_at = excluded.due_at,
      currency = excluded.currency,
      amount = excluded.amount,
      payload_hash = excluded.payload_hash,
      updated_at = now()
    where tax_documents_staging.status = 'pending';
    imported_count := imported_count + 1;
  end loop;

  update public.tax_sync_jobs
  set status = 'completed',
      locked_at = null,
      locked_by = null,
      last_error = null,
      completed_at = now()
  where id = job.id;
  update public.tax_connections
  set status = 'active',
      last_synced_at = now(),
      last_error = null
  where id = job.connection_id;

  insert into public.audit_events
    (organization_id, entity_type, entity_id, action, metadata)
  values
    (job.organization_id, 'tax_sync', job.id, 'completed',
     jsonb_build_object('provider', provider, 'documents', imported_count));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, job.organization_id, 'tax_sync', job.id,
     'tax-sync.completed', 1,
     jsonb_build_object('provider', provider, 'documents', imported_count));
  return true;
end;
$$;

create or replace function public.review_tax_document(
  staged_document_id uuid,
  decision text,
  idempotency_key text,
  rejection_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  document public.tax_documents_staging%rowtype;
  matched_client_id uuid;
  created_invoice_id uuid;
  event_id uuid := gen_random_uuid();
  normalized_reason text := nullif(trim(rejection_reason), '');
  request_hash text;
  stored_operation text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede revisar documentos tributarios.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if decision not in ('import', 'reject') then
    raise exception 'La decisión tributaria es inválida.';
  end if;
  if decision = 'reject'
     and (normalized_reason is null
          or length(normalized_reason) not between 3 and 500) then
    raise exception 'El rechazo requiere un motivo de 3 a 500 caracteres.';
  end if;
  if decision = 'import' and normalized_reason is not null then
    raise exception 'Una importación no admite motivo de rechazo.';
  end if;

  request_hash := encode(
    digest(
      concat_ws(
        '|',
        staged_document_id::text,
        decision,
        coalesce(normalized_reason, '')
      ),
      'sha256'
    ),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'review_tax_document',
     request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;

  select keys.operation, keys.request_hash, keys.response_body,
         keys.completed_at
  into stored_operation, stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = review_tax_document.idempotency_key
  for update;
  if stored_operation <> 'review_tax_document' or stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  select * into document
  from public.tax_documents_staging as staged
  where staged.id = review_tax_document.staged_document_id
    and staged.organization_id = current_org_id
  for update;
  if document.id is null then
    raise exception 'El documento tributario no pertenece a la organización.';
  end if;
  if document.status <> 'pending' then
    raise exception 'El documento tributario ya fue revisado.';
  end if;

  if decision = 'reject' then
    update public.tax_documents_staging
    set status = 'rejected',
        reviewed_by = current_actor_id,
        reviewed_at = now(),
        rejection_reason = normalized_reason
    where id = document.id;

    insert into public.audit_events
      (organization_id, actor_id, entity_type, entity_id, action, metadata)
    values
      (current_org_id, current_actor_id, 'tax_document', document.id,
       'rejected',
       jsonb_build_object(
         'provider', document.provider_key,
         'externalId', document.external_id,
         'reason', normalized_reason
       ));
    insert into public.outbox_events
      (id, organization_id, aggregate_type, aggregate_id, event_type,
       event_version, payload)
    values
      (event_id, current_org_id, 'tax_document', document.id,
       'tax-document.rejected', 1,
       jsonb_build_object(
         'provider', document.provider_key,
         'externalId', document.external_id
       ));

    response := jsonb_build_object(
      'stagedDocumentId', document.id,
      'status', 'rejected',
      'eventId', event_id
    );
  else
    select clients.id into matched_client_id
    from public.clients
    where clients.organization_id = current_org_id
      and clients.tax_id_normalized = document.client_tax_id_normalized
      and clients.deleted_at is null;
    if matched_client_id is null then
      raise exception 'No existe un cliente activo con ese identificador fiscal.';
    end if;
    if not exists (
      select 1
      from public.organizations
      where organizations.id = current_org_id
        and organizations.currency = document.currency
    ) then
      raise exception 'La moneda tributaria no corresponde a la organización.';
    end if;
    if exists (
      select 1
      from public.invoices
      where invoices.organization_id = current_org_id
        and invoices.number = document.number
    ) then
      raise exception 'Ya existe una factura con ese número.';
    end if;
    if exists (
      select 1
      from public.invoices
      where invoices.organization_id = current_org_id
        and invoices.source_kind = 'tax_document'
        and invoices.source_provider = document.provider_key
        and invoices.source_external_id = document.external_id
    ) then
      raise exception 'El documento tributario ya originó una factura.';
    end if;

    created_invoice_id := gen_random_uuid();
    insert into public.invoices
      (id, organization_id, client_id, number, issued_at, due_at, currency,
       original_amount, outstanding_amount, source_kind, source_provider,
       source_external_id)
    values
      (created_invoice_id, current_org_id, matched_client_id, document.number,
       document.issued_at, document.due_at, document.currency,
       document.amount, document.amount, 'tax_document',
       document.provider_key, document.external_id);

    update public.tax_documents_staging
    set status = 'imported',
        imported_invoice_id = created_invoice_id,
        reviewed_by = current_actor_id,
        reviewed_at = now()
    where id = document.id;

    insert into public.audit_events
      (organization_id, actor_id, entity_type, entity_id, action, metadata)
    values
      (current_org_id, current_actor_id, 'invoice', created_invoice_id,
       'created',
       jsonb_build_object(
         'number', document.number,
         'amount', document.amount,
         'currency', document.currency,
         'sourceKind', 'tax_document',
         'sourceProvider', document.provider_key,
         'stagedDocumentId', document.id
       ));
    insert into public.outbox_events
      (id, organization_id, aggregate_type, aggregate_id, event_type,
       event_version, payload)
    values
      (event_id, current_org_id, 'invoice', created_invoice_id,
       'invoice.created', 1,
       jsonb_build_object(
         'number', document.number,
         'amount', document.amount,
         'currency', document.currency,
         'sourceKind', 'tax_document',
         'sourceProvider', document.provider_key,
         'stagedDocumentId', document.id
       ));

    response := jsonb_build_object(
      'stagedDocumentId', document.id,
      'status', 'imported',
      'invoiceId', created_invoice_id,
      'eventId', event_id
    );
  end if;

  update public.idempotency_keys
  set response_status = case when decision = 'import' then 201 else 200 end,
      response_body = response,
      completed_at = now(),
      locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = review_tax_document.idempotency_key;
  return response;
end;
$$;

revoke all on function public.enqueue_tax_sync(date, date, text)
from public, anon;
grant execute on function public.enqueue_tax_sync(date, date, text)
to authenticated;
revoke all on function public.review_tax_document(
  uuid, text, text, text
) from public, anon;
grant execute on function public.review_tax_document(
  uuid, text, text, text
) to authenticated;
revoke all on function public.claim_tax_sync_jobs(text, integer)
from public, anon, authenticated;
grant execute on function public.claim_tax_sync_jobs(text, integer)
to service_role;
revoke all on function public.complete_tax_sync_job(
  uuid, text, boolean, jsonb, text
) from public, anon, authenticated;
grant execute on function public.complete_tax_sync_job(
  uuid, text, boolean, jsonb, text
) to service_role;

create or replace function public.register_payment(
  invoice_id uuid,
  amount numeric,
  currency text,
  method text,
  reference text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_hash text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  payment_id uuid := gen_random_uuid();
  event_id uuid := gen_random_uuid();
  remaining_balance numeric(18, 4);
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede registrar pagos.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if amount <= 0 then
    raise exception 'El monto debe ser mayor que cero.';
  end if;

  request_hash := encode(
    digest(
      concat_ws('|', invoice_id::text, amount::text, currency, method,
                coalesce(reference, '')),
      'sha256'
    ),
    'hex'
  );

  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'register_payment', request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;

  select keys.request_hash, keys.response_body, keys.completed_at
  into stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = register_payment.idempotency_key
  for update;

  if stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then
    return stored_response;
  end if;

  insert into public.payments
    (id, organization_id, invoice_id, idempotency_key, currency, amount,
     paid_at, method, reference, created_by)
  values
    (payment_id, current_org_id, invoice_id, idempotency_key, currency, amount,
     now(), method, reference, current_actor_id);

  select outstanding_amount into remaining_balance
  from public.invoices
  where id = invoice_id and invoices.organization_id = current_org_id;

  if remaining_balance = 0 then
    update public.payment_promises
    set kept = true
    where payment_promises.invoice_id = register_payment.invoice_id
      and payment_promises.organization_id = current_org_id
      and kept is null;
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'payment', payment_id, 'registered',
     jsonb_build_object('invoiceId', invoice_id, 'amount', amount,
                        'currency', currency, 'idempotencyKey', idempotency_key));

  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'invoice', invoice_id, 'payment.registered', 1,
     jsonb_build_object('paymentId', payment_id, 'amount', amount,
                        'currency', currency, 'method', method));

  response := jsonb_build_object(
    'paymentId', payment_id,
    'invoiceId', invoice_id,
    'remainingBalance', remaining_balance,
    'eventId', event_id
  );

  update public.idempotency_keys
  set response_status = 201,
      response_body = response,
      completed_at = now(),
      locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = register_payment.idempotency_key;

  return response;
end;
$$;

revoke all on function public.register_payment(
  uuid, numeric, text, text, text, text
) from public, anon;
grant execute on function public.register_payment(
  uuid, numeric, text, text, text, text
) to authenticated;

create or replace function public.enqueue_bank_sync(
  date_from date,
  date_to date,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  connection public.bank_connections%rowtype;
  job public.bank_sync_jobs%rowtype;
  request_hash text;
  event_id uuid := gen_random_uuid();
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede sincronizar movimientos bancarios.';
  end if;
  if not public.feature_enabled('bank_sync_v1', current_org_id, now()) then
    raise exception 'La sincronización bancaria no está habilitada.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if date_from is null or date_to is null
     or date_to < date_from or date_to - date_from > 366 then
    raise exception 'El periodo bancario es inválido.';
  end if;

  select * into connection
  from public.bank_connections
  where organization_id = current_org_id
    and status = 'active';
  if connection.id is null then
    raise exception 'No existe una conexión bancaria activa.';
  end if;

  request_hash := encode(
    digest(
      concat_ws(
        '|',
        connection.provider_key,
        date_from::text,
        date_to::text
      ),
      'sha256'
    ),
    'hex'
  );
  insert into public.bank_sync_jobs
    (organization_id, connection_id, idempotency_key, request_hash,
     date_from, date_to, created_by)
  values
    (current_org_id, connection.id, idempotency_key, request_hash,
     date_from, date_to, current_actor_id)
  on conflict on constraint bank_sync_jobs_organization_idempotency_unique
  do nothing
  returning * into job;

  if job.id is null then
    select * into job
    from public.bank_sync_jobs
    where organization_id = current_org_id
      and bank_sync_jobs.idempotency_key = enqueue_bank_sync.idempotency_key;
    if job.request_hash <> request_hash then
      raise exception 'La clave idempotente fue usada con otra solicitud.';
    end if;
    return jsonb_build_object(
      'jobId', job.id,
      'status', job.status,
      'duplicate', true
    );
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'bank_sync', job.id, 'queued',
     jsonb_build_object(
       'provider', connection.provider_key,
       'dateFrom', date_from,
       'dateTo', date_to
     ));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'bank_sync', job.id, 'bank-sync.queued', 1,
     jsonb_build_object(
       'provider', connection.provider_key,
       'dateFrom', date_from,
       'dateTo', date_to
     ));
  return jsonb_build_object(
    'jobId', job.id,
    'status', job.status,
    'duplicate', false
  );
end;
$$;

create or replace function public.claim_bank_sync_jobs(
  worker_id text,
  batch_size integer default 10
)
returns table (
  job_id uuid,
  organization_id uuid,
  provider_key text,
  currency text,
  date_from date,
  date_to date
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select jobs.id
    from public.bank_sync_jobs as jobs
    where jobs.status in ('queued', 'failed')
      and jobs.attempts < 6
      and jobs.available_at <= now()
      and (
        jobs.locked_at is null
        or jobs.locked_at < now() - interval '15 minutes'
      )
    order by jobs.created_at
    for update skip locked
    limit greatest(1, least(batch_size, 100))
  )
  update public.bank_sync_jobs as jobs
  set status = 'processing',
      locked_at = now(),
      locked_by = worker_id,
      attempts = jobs.attempts + 1
  from candidates,
       public.bank_connections as connections
  where jobs.id = candidates.id
    and connections.id = jobs.connection_id
  returning
    jobs.id,
    jobs.organization_id,
    connections.provider_key,
    connections.currency,
    jobs.date_from,
    jobs.date_to
$$;

create or replace function public.complete_bank_sync_job(
  job_id uuid,
  worker_id text,
  success boolean,
  movements jsonb default '[]'::jsonb,
  error text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  job public.bank_sync_jobs%rowtype;
  provider text;
  organization_currency text;
  organization_timezone text;
  item jsonb;
  movement_occurred_at timestamptz;
  imported_count integer := 0;
  event_id uuid := gen_random_uuid();
begin
  select * into job
  from public.bank_sync_jobs as jobs
  where jobs.id = complete_bank_sync_job.job_id
    and jobs.status = 'processing'
    and jobs.locked_by = complete_bank_sync_job.worker_id
  for update;
  if job.id is null then return false; end if;

  select connections.provider_key, connections.currency,
         organizations.timezone
  into provider, organization_currency, organization_timezone
  from public.bank_connections as connections
  join public.organizations
    on organizations.id = connections.organization_id
  where connections.id = job.connection_id;

  if not success then
    update public.bank_sync_jobs
    set status = 'failed',
        available_at = now() +
          make_interval(secs => least(3600, (30 * power(2, attempts))::integer)),
        locked_at = null,
        locked_by = null,
        last_error = left(coalesce(error, 'Error bancario.'), 500)
    where id = job.id;
    update public.bank_connections
    set status = case when job.attempts >= 6 then 'error' else status end,
        last_error = left(coalesce(error, 'Error bancario.'), 500)
    where id = job.connection_id;
    return true;
  end if;

  if jsonb_typeof(movements) <> 'array'
     or jsonb_array_length(movements) > 5000 then
    raise exception 'La respuesta bancaria no es un lote válido.';
  end if;

  for item in select value from jsonb_array_elements(movements)
  loop
    if coalesce(item->>'externalId', '') = ''
       or (item->>'occurredAt') is null
       or (item->>'currency') is null
       or (item->>'amount') is null
       or (item->>'direction') not in ('credit', 'debit') then
      raise exception 'El proveedor entregó un movimiento incompleto.';
    end if;
    if item->>'currency' <> organization_currency then
      raise exception 'El proveedor entregó una moneda incompatible.';
    end if;
    movement_occurred_at := (item->>'occurredAt')::timestamptz;
    if (movement_occurred_at at time zone organization_timezone)::date
       not between job.date_from and job.date_to then
      raise exception 'El proveedor entregó un movimiento fuera del periodo.';
    end if;

    insert into public.bank_movements
      (organization_id, job_id, connection_id, provider_key, external_id,
       occurred_at, amount, currency, direction, reference, payload_hash)
    values
      (job.organization_id, job.id, job.connection_id, provider,
       item->>'externalId', movement_occurred_at, (item->>'amount')::numeric,
       item->>'currency', item->>'direction',
       coalesce(item->>'reference', ''),
       encode(digest(item::text, 'sha256'), 'hex'))
    on conflict (organization_id, provider_key, external_id)
    do update set
      job_id = excluded.job_id,
      occurred_at = excluded.occurred_at,
      amount = excluded.amount,
      currency = excluded.currency,
      direction = excluded.direction,
      reference = excluded.reference,
      payload_hash = excluded.payload_hash,
      updated_at = now()
    where bank_movements.status = 'pending';
    imported_count := imported_count + 1;
  end loop;

  update public.bank_sync_jobs
  set status = 'completed',
      locked_at = null,
      locked_by = null,
      last_error = null,
      completed_at = now()
  where id = job.id;
  update public.bank_connections
  set status = 'active',
      last_synced_at = now(),
      last_error = null
  where id = job.connection_id;

  insert into public.audit_events
    (organization_id, entity_type, entity_id, action, metadata)
  values
    (job.organization_id, 'bank_sync', job.id, 'completed',
     jsonb_build_object('provider', provider, 'movements', imported_count));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, job.organization_id, 'bank_sync', job.id,
     'bank-sync.completed', 1,
     jsonb_build_object('provider', provider, 'movements', imported_count));
  return true;
end;
$$;

create or replace function public.review_bank_movement(
  movement_id uuid,
  decision text,
  invoice_id uuid,
  idempotency_key text,
  ignored_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  movement public.bank_movements%rowtype;
  normalized_reason text := nullif(trim(ignored_reason), '');
  request_hash text;
  stored_operation text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  payment_response jsonb;
  event_id uuid := gen_random_uuid();
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede conciliar movimientos bancarios.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if decision not in ('reconcile', 'ignore') then
    raise exception 'La decisión bancaria es inválida.';
  end if;
  if decision = 'reconcile'
     and (invoice_id is null or normalized_reason is not null) then
    raise exception 'La conciliación requiere factura y no admite motivo.';
  end if;
  if decision = 'ignore'
     and (
       invoice_id is not null
       or normalized_reason is null
       or length(normalized_reason) not between 3 and 500
     ) then
    raise exception 'Ignorar requiere un motivo de 3 a 500 caracteres.';
  end if;

  request_hash := encode(
    digest(
      concat_ws(
        '|',
        movement_id::text,
        decision,
        coalesce(invoice_id::text, ''),
        coalesce(normalized_reason, '')
      ),
      'sha256'
    ),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'review_bank_movement',
     request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.operation, keys.request_hash, keys.response_body,
         keys.completed_at
  into stored_operation, stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = review_bank_movement.idempotency_key
  for update;
  if stored_operation <> 'review_bank_movement'
     or stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  select * into movement
  from public.bank_movements as bank_movement
  where bank_movement.id = review_bank_movement.movement_id
    and bank_movement.organization_id = current_org_id
  for update;
  if movement.id is null then
    raise exception 'El movimiento bancario no pertenece a la organización.';
  end if;
  if movement.status <> 'pending' then
    raise exception 'El movimiento bancario ya fue revisado.';
  end if;

  if decision = 'ignore' then
    update public.bank_movements
    set status = 'ignored',
        reviewed_by = current_actor_id,
        reviewed_at = now(),
        ignored_reason = normalized_reason
    where id = movement.id;
    insert into public.audit_events
      (organization_id, actor_id, entity_type, entity_id, action, metadata)
    values
      (current_org_id, current_actor_id, 'bank_movement', movement.id,
       'ignored',
       jsonb_build_object(
         'provider', movement.provider_key,
         'externalId', movement.external_id,
         'reason', normalized_reason
       ));
    insert into public.outbox_events
      (id, organization_id, aggregate_type, aggregate_id, event_type,
       event_version, payload)
    values
      (event_id, current_org_id, 'bank_movement', movement.id,
       'bank-movement.ignored', 1,
       jsonb_build_object(
         'provider', movement.provider_key,
         'externalId', movement.external_id
       ));
    response := jsonb_build_object(
      'movementId', movement.id,
      'status', 'ignored',
      'eventId', event_id
    );
  else
    if movement.direction <> 'credit' then
      raise exception 'Solo un abono puede convertirse en pago.';
    end if;
    payment_response := public.register_payment(
      invoice_id,
      movement.amount,
      movement.currency,
      'transfer',
      nullif(movement.reference, ''),
      idempotency_key || ':bank-payment'
    );
    update public.bank_movements
    set status = 'reconciled',
        matched_invoice_id = invoice_id,
        reconciled_payment_id = (payment_response->>'paymentId')::uuid,
        reviewed_by = current_actor_id,
        reviewed_at = now(),
        reconciled_at = now()
    where id = movement.id;
    insert into public.audit_events
      (organization_id, actor_id, entity_type, entity_id, action, metadata)
    values
      (current_org_id, current_actor_id, 'bank_movement', movement.id,
       'reconciled',
       jsonb_build_object(
         'invoiceId', invoice_id,
         'paymentId', payment_response->>'paymentId',
         'amount', movement.amount,
         'currency', movement.currency
       ));
    insert into public.outbox_events
      (id, organization_id, aggregate_type, aggregate_id, event_type,
       event_version, payload)
    values
      (event_id, current_org_id, 'bank_movement', movement.id,
       'bank-movement.reconciled', 1,
       jsonb_build_object(
         'invoiceId', invoice_id,
         'paymentId', payment_response->>'paymentId',
         'amount', movement.amount,
         'currency', movement.currency
       ));
    response := jsonb_build_object(
      'movementId', movement.id,
      'status', 'reconciled',
      'invoiceId', invoice_id,
      'paymentId', payment_response->>'paymentId',
      'remainingBalance', payment_response->'remainingBalance',
      'eventId', event_id
    );
  end if;

  update public.idempotency_keys
  set response_status = case when decision = 'reconcile' then 201 else 200 end,
      response_body = response,
      completed_at = now(),
      locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = review_bank_movement.idempotency_key;
  return response;
end;
$$;

revoke all on function public.enqueue_bank_sync(date, date, text)
from public, anon;
grant execute on function public.enqueue_bank_sync(date, date, text)
to authenticated;
revoke all on function public.claim_bank_sync_jobs(text, integer)
from public, anon, authenticated;
grant execute on function public.claim_bank_sync_jobs(text, integer)
to service_role;
revoke all on function public.complete_bank_sync_job(
  uuid, text, boolean, jsonb, text
) from public, anon, authenticated;
grant execute on function public.complete_bank_sync_job(
  uuid, text, boolean, jsonb, text
) to service_role;
revoke all on function public.review_bank_movement(
  uuid, text, uuid, text, text
) from public, anon;
grant execute on function public.review_bank_movement(
  uuid, text, uuid, text, text
) to authenticated;

create or replace function public.create_invoice(
  client_id uuid,
  number text,
  issued_at date,
  due_at date,
  currency text,
  amount numeric,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_hash text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  invoice_id uuid := gen_random_uuid();
  event_id uuid := gen_random_uuid();
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede crear facturas.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if amount <= 0 or due_at < issued_at or length(trim(number)) = 0 then
    raise exception 'Los datos de la factura son inválidos.';
  end if;
  if not exists (
    select 1 from public.organizations
    where id = current_org_id
      and organizations.currency = create_invoice.currency
  ) then
    raise exception 'La moneda no corresponde a la organización.';
  end if;
  if not exists (
    select 1 from public.clients
    where id = create_invoice.client_id
      and organization_id = current_org_id
      and deleted_at is null
  ) then
    raise exception 'El cliente no pertenece a la organización.';
  end if;

  request_hash := encode(
    digest(
      concat_ws('|', client_id::text, number, issued_at::text, due_at::text,
                currency, amount::text),
      'sha256'
    ),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'create_invoice', request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;

  select keys.request_hash, keys.response_body, keys.completed_at
  into stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = create_invoice.idempotency_key
  for update;
  if stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  insert into public.invoices
    (id, organization_id, client_id, number, issued_at, due_at, currency,
     original_amount, outstanding_amount)
  values
    (invoice_id, current_org_id, client_id, number, issued_at, due_at, currency,
     amount, amount);

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'invoice', invoice_id, 'created',
     jsonb_build_object('number', number, 'amount', amount, 'currency', currency));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'invoice', invoice_id, 'invoice.created', 1,
     jsonb_build_object('number', number, 'amount', amount, 'currency', currency));

  response := jsonb_build_object('invoiceId', invoice_id, 'eventId', event_id);
  update public.idempotency_keys
  set response_status = 201, response_body = response,
      completed_at = now(), locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = create_invoice.idempotency_key;
  return response;
end;
$$;

create or replace function public.register_payment_promise(
  invoice_id uuid,
  promised_for date,
  promised_amount numeric,
  currency text,
  note text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  current_status public.invoice_status;
  invoice_currency text;
  current_balance numeric(18, 4);
  request_hash text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  promise_id uuid := gen_random_uuid();
  event_id uuid := gen_random_uuid();
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector', 'sales') then
    raise exception 'El rol no puede registrar promesas.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if promised_amount <= 0 then
    raise exception 'El monto prometido debe ser mayor que cero.';
  end if;

  select status, invoices.currency, outstanding_amount
  into current_status, invoice_currency, current_balance
  from public.invoices
  where id = register_payment_promise.invoice_id
    and organization_id = current_org_id
  for update;
  if current_status is null or current_status in ('paid', 'cancelled') then
    raise exception 'La factura no admite una promesa.';
  end if;
  if currency <> invoice_currency then
    raise exception 'La moneda de la promesa no coincide con la factura.';
  end if;
  if promised_amount > current_balance then
    raise exception 'La promesa supera el saldo pendiente.';
  end if;

  request_hash := encode(
    digest(
      concat_ws('|', invoice_id::text, promised_for::text,
                promised_amount::text, currency, coalesce(note, '')),
      'sha256'
    ),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'register_payment_promise',
     request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;

  select keys.request_hash, keys.response_body, keys.completed_at
  into stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = register_payment_promise.idempotency_key
  for update;
  if stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  update public.payment_promises
  set kept = false
  where payment_promises.invoice_id = register_payment_promise.invoice_id
    and organization_id = current_org_id
    and kept is null;
  insert into public.payment_promises
    (id, organization_id, invoice_id, promised_for, promised_amount, currency,
     note, created_by)
  values
    (promise_id, current_org_id, invoice_id, promised_for, promised_amount,
     currency, note, current_actor_id);
  update public.invoices
  set status = 'promised'
  where id = register_payment_promise.invoice_id
    and organization_id = current_org_id;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'payment_promise', promise_id,
     'registered', jsonb_build_object('invoiceId', invoice_id,
       'promisedFor', promised_for, 'promisedAmount', promised_amount,
       'currency', currency));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'invoice', invoice_id,
     'payment-promise.registered', 1,
     jsonb_build_object('promiseId', promise_id, 'promisedFor', promised_for,
                        'promisedAmount', promised_amount, 'currency', currency));

  response := jsonb_build_object('promiseId', promise_id, 'eventId', event_id);
  update public.idempotency_keys
  set response_status = 201, response_body = response,
      completed_at = now(), locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = register_payment_promise.idempotency_key;
  return response;
end;
$$;

create or replace function public.record_credit_evaluation(
  client_id uuid,
  requested_amount numeric,
  currency text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  client_risk public.risk_level;
  risk_value public.risk_level;
  credit_currency text;
  credit_limit_value numeric(18, 4);
  used_credit numeric(18, 4);
  available_credit_value numeric(18, 4);
  worst_delay integer;
  decision_value text;
  rationale_value text;
  request_hash text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  evaluation_id uuid := gen_random_uuid();
  event_id uuid := gen_random_uuid();
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector', 'sales') then
    raise exception 'El rol no puede registrar evaluaciones.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if requested_amount <= 0
     or requested_amount <>
       round(requested_amount, public.currency_fraction_digits(currency)) then
    raise exception 'La evaluación contiene datos inválidos.';
  end if;
  select risk, clients.credit_currency, credit_limit
  into client_risk, credit_currency, credit_limit_value
  from public.clients
  where id = record_credit_evaluation.client_id
    and organization_id = current_org_id
    and deleted_at is null;
  if client_risk is null then
    raise exception 'El cliente no pertenece a la organización.';
  end if;
  if currency <> credit_currency then
    raise exception 'La moneda de la evaluación no coincide con el cliente.';
  end if;

  select
    coalesce(sum(outstanding_amount), 0),
    coalesce(max(greatest(current_date - due_at, 0)), 0)
  into used_credit, worst_delay
  from public.invoices
  where invoices.client_id = record_credit_evaluation.client_id
    and invoices.organization_id = current_org_id
    and status not in ('paid', 'cancelled')
    and deleted_at is null;

  available_credit_value := greatest(credit_limit_value - used_credit, 0);
  risk_value := case
    when client_risk = 'critical' or worst_delay > 30
      or used_credit >= credit_limit_value then 'critical'::public.risk_level
    when client_risk = 'watch' or worst_delay > 0
      or used_credit * 10 >= credit_limit_value * 8
      then 'watch'::public.risk_level
    else 'healthy'::public.risk_level
  end;
  if risk_value = 'critical' or requested_amount > available_credit_value then
    decision_value := 'rejected';
    rationale_value := case
      when risk_value = 'critical'
        then 'El cliente tiene deuda crítica o agotó su línea.'
      else 'El pedido supera el crédito disponible.'
    end;
  elsif risk_value = 'watch'
     or requested_amount * 10 > available_credit_value * 7 then
    decision_value := 'review';
    rationale_value :=
      'Requiere aprobación por atraso o uso elevado de la línea.';
  else
    decision_value := 'approved';
    rationale_value := 'Cuenta saludable y crédito suficiente.';
  end if;

  request_hash := encode(
    digest(
      concat_ws('|', client_id::text, requested_amount::text,
                currency),
      'sha256'
    ),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'record_credit_evaluation',
     request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.request_hash, keys.response_body, keys.completed_at
  into stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = record_credit_evaluation.idempotency_key
  for update;
  if stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  insert into public.credit_evaluations
    (id, organization_id, client_id, requested_amount, available_credit,
     currency, risk, decision, rationale, decided_by)
  values
    (evaluation_id, current_org_id, client_id, requested_amount,
     available_credit_value, currency, risk_value, decision_value,
     rationale_value,
     current_actor_id);
  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'credit_evaluation', evaluation_id,
     'recorded', jsonb_build_object('clientId', client_id,
       'requestedAmount', requested_amount, 'currency', currency,
       'decision', decision_value));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'client', client_id,
     'credit-evaluation.recorded', 1,
     jsonb_build_object('evaluationId', evaluation_id,
       'requestedAmount', requested_amount,
       'availableCredit', available_credit_value,
       'currency', currency, 'decision', decision_value));

  response := jsonb_build_object(
    'evaluationId', evaluation_id,
    'clientId', client_id,
    'requestedAmount', requested_amount,
    'availableCredit', available_credit_value,
    'currency', currency,
    'risk', risk_value,
    'decision', decision_value,
    'rationale', rationale_value,
    'eventId', event_id
  );
  update public.idempotency_keys
  set response_status = 201, response_body = response,
      completed_at = now(), locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = record_credit_evaluation.idempotency_key;
  return response;
end;
$$;

create or replace function public.import_invoices(
  invoices jsonb,
  currency text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_hash text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  import_id uuid := gen_random_uuid();
  event_id uuid := gen_random_uuid();
  item jsonb;
  created_invoice_id uuid;
  imported_ids jsonb := '[]'::jsonb;
  imported_count integer := 0;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede importar facturas.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if jsonb_typeof(invoices) <> 'array' or jsonb_array_length(invoices) = 0 then
    raise exception 'La importación no contiene facturas.';
  end if;
  if not exists (
    select 1 from public.organizations
    where id = current_org_id
      and organizations.currency = import_invoices.currency
  ) then
    raise exception 'La moneda no corresponde a la organización.';
  end if;

  request_hash := encode(
    digest(concat_ws('|', invoices::text, currency), 'sha256'),
    'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'import_invoices', request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.request_hash, keys.response_body, keys.completed_at
  into stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = import_invoices.idempotency_key
  for update;
  if stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;

  for item in select value from jsonb_array_elements(invoices)
  loop
    if not exists (
      select 1 from public.clients
      where id = (item->>'clientId')::uuid
        and organization_id = current_org_id
        and deleted_at is null
    ) then
      raise exception 'Una factura contiene un cliente ajeno.';
    end if;
    if (item->>'amount')::numeric <= 0
       or (item->>'dueAt')::date < (item->>'issuedAt')::date
       or length(trim(item->>'number')) = 0 then
      raise exception 'Una factura importada contiene datos inválidos.';
    end if;

    created_invoice_id := gen_random_uuid();
    insert into public.invoices
      (id, organization_id, client_id, number, issued_at, due_at, currency,
       original_amount, outstanding_amount)
    values
      (created_invoice_id, current_org_id, (item->>'clientId')::uuid,
       item->>'number', (item->>'issuedAt')::date, (item->>'dueAt')::date,
       currency, (item->>'amount')::numeric, (item->>'amount')::numeric)
    on conflict (organization_id, number) do nothing
    returning id into created_invoice_id;
    if created_invoice_id is not null then
      imported_ids := imported_ids || jsonb_build_array(created_invoice_id);
      imported_count := imported_count + 1;
    end if;
  end loop;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'invoice_import', import_id, 'completed',
     jsonb_build_object('imported', imported_count, 'currency', currency));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'invoice_import', import_id,
     'invoices.imported', 1,
     jsonb_build_object('count', imported_count, 'invoiceIds', imported_ids,
                        'currency', currency));

  response := jsonb_build_object(
    'importId', import_id, 'imported', imported_count, 'eventId', event_id
  );
  update public.idempotency_keys
  set response_status = 201, response_body = response,
      completed_at = now(), locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = import_invoices.idempotency_key;
  return response;
end;
$$;

revoke all on function public.create_invoice(
  uuid, text, date, date, text, numeric, text
) from public, anon;
grant execute on function public.create_invoice(
  uuid, text, date, date, text, numeric, text
) to authenticated;
revoke all on function public.register_payment_promise(
  uuid, date, numeric, text, text, text
) from public, anon;
grant execute on function public.register_payment_promise(
  uuid, date, numeric, text, text, text
) to authenticated;
revoke all on function public.record_credit_evaluation(
  uuid, numeric, text, text
) from public, anon;
grant execute on function public.record_credit_evaluation(
  uuid, numeric, text, text
) to authenticated;
revoke all on function public.import_invoices(jsonb, text, text)
from public, anon;
grant execute on function public.import_invoices(jsonb, text, text)
to authenticated;

create or replace function public.enqueue_whatsapp_message(
  client_id uuid,
  invoice_id uuid,
  template_name text,
  template_language text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  message_id uuid := gen_random_uuid();
  event_id uuid := gen_random_uuid();
  computed_hash text;
  existing_message public.message_events%rowtype;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede enviar mensajes de cobranza.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if length(trim(template_name)) = 0 then
    raise exception 'La plantilla es obligatoria.';
  end if;
  if not exists (
    select 1 from public.clients
    where id = enqueue_whatsapp_message.client_id
      and organization_id = current_org_id
      and whatsapp_opt_in_at is not null
      and do_not_contact = false
      and deleted_at is null
  ) then
    raise exception 'El cliente no está disponible o no autorizó WhatsApp.';
  end if;
  if invoice_id is not null and not exists (
    select 1 from public.invoices
    where id = enqueue_whatsapp_message.invoice_id
      and organization_id = current_org_id
  ) then
    raise exception 'La factura no pertenece a la organización.';
  end if;

  computed_hash := encode(
    digest(
      concat_ws('|', client_id::text, coalesce(invoice_id::text, ''),
                template_name, template_language),
      'sha256'
    ),
    'hex'
  );

  insert into public.message_events
    (id, organization_id, client_id, invoice_id, direction, channel,
     idempotency_key, request_hash, template_name, template_language, status)
  values
    (message_id, current_org_id, client_id, invoice_id, 'outbound', 'whatsapp',
     idempotency_key, computed_hash, template_name, template_language, 'queued')
  on conflict on constraint message_events_organization_idempotency_unique
  do nothing
  returning * into existing_message;

  if not found then
    select * into existing_message
    from public.message_events
    where organization_id = current_org_id
      and message_events.idempotency_key =
        enqueue_whatsapp_message.idempotency_key
    for update;
    if existing_message.request_hash <> computed_hash then
      raise exception 'La clave idempotente fue usada con otra solicitud.';
    end if;
    return jsonb_build_object(
      'messageId', existing_message.id,
      'status', existing_message.status,
      'duplicate', true
    );
  end if;

  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values
    (current_org_id, current_actor_id, 'message', message_id, 'queued',
     jsonb_build_object('clientId', client_id, 'invoiceId', invoice_id,
                        'template', template_name));
  insert into public.outbox_events
    (id, organization_id, aggregate_type, aggregate_id, event_type,
     event_version, payload)
  values
    (event_id, current_org_id, 'message', message_id, 'message.queued', 1,
     jsonb_build_object('clientId', client_id, 'invoiceId', invoice_id,
                        'template', template_name));

  response := jsonb_build_object(
    'messageId', message_id, 'status', 'queued', 'duplicate', false
  );
  return response;
end;
$$;

revoke all on function public.enqueue_whatsapp_message(
  uuid, uuid, text, text, text
) from public, anon;
grant execute on function public.enqueue_whatsapp_message(
  uuid, uuid, text, text, text
) to authenticated;

grant usage on schema public to authenticated, service_role;
grant select on
  public.organizations,
  public.country_packs,
  public.whatsapp_connections,
  public.profiles,
  public.clients,
  public.client_contacts,
  public.invoices,
  public.payment_promises,
  public.payments,
  public.credit_evaluations,
  public.message_events,
  public.audit_events,
  public.api_clients,
  public.feature_flags,
  public.retention_runs,
  public.tax_connections,
  public.tax_sync_jobs,
  public.tax_documents_staging,
  public.collection_rules,
  public.collection_tasks,
  public.invoice_disputes,
  public.bank_connections,
  public.bank_sync_jobs,
  public.bank_movements,
  public.payment_links,
  public.subscriptions,
  public.strategic_goals,
  public.strategic_snapshots
to authenticated;
grant insert, update on public.clients to authenticated;
grant insert, update on
  public.collection_rules,
  public.collection_tasks,
  public.invoice_disputes,
  public.payment_links
to authenticated;

alter table public.organizations enable row level security;
alter table public.country_packs enable row level security;
alter table public.whatsapp_connections enable row level security;
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_contacts enable row level security;
alter table public.invoices enable row level security;
alter table public.payment_promises enable row level security;
alter table public.payments enable row level security;
alter table public.credit_evaluations enable row level security;
alter table public.message_events enable row level security;
alter table public.audit_events enable row level security;
alter table public.api_clients enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.outbox_events enable row level security;
alter table public.outbox_consumers enable row level security;
alter table public.outbox_deliveries enable row level security;
alter table public.event_metrics_hourly enable row level security;
alter table public.feature_flags enable row level security;
alter table public.retention_runs enable row level security;
alter table public.tax_connections enable row level security;
alter table public.tax_sync_jobs enable row level security;
alter table public.tax_documents_staging enable row level security;
alter table public.collection_rules enable row level security;
alter table public.collection_tasks enable row level security;
alter table public.invoice_disputes enable row level security;
alter table public.bank_connections enable row level security;
alter table public.bank_sync_jobs enable row level security;
alter table public.bank_movements enable row level security;
alter table public.payment_links enable row level security;
alter table public.subscriptions enable row level security;
alter table public.strategic_goals enable row level security;
alter table public.strategic_snapshots enable row level security;

create policy "members read their organization"
on public.organizations for select
using (id = public.current_organization_id());

create policy "authenticated members read country packs"
on public.country_packs for select
to authenticated
using (true);

create policy "members read coworkers"
on public.profiles for select
using (organization_id = public.current_organization_id());

create policy "members read whatsapp connection"
on public.whatsapp_connections for select
using (organization_id = public.current_organization_id());

create policy "administrators manage whatsapp connection"
on public.whatsapp_connections for all
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
)
with check (organization_id = public.current_organization_id());

create policy "members read own clients"
on public.clients for select
using (organization_id = public.current_organization_id())
;

create policy "authorized members create clients"
on public.clients for insert
with check (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector', 'sales')
);

create policy "authorized members update clients"
on public.clients for update
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector')
)
with check (organization_id = public.current_organization_id());

create policy "members read own client contacts"
on public.client_contacts for select
using (organization_id = public.current_organization_id());

create policy "authorized members manage client contacts"
on public.client_contacts for all
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector')
)
with check (organization_id = public.current_organization_id());

create policy "members read own invoices"
on public.invoices for select
using (organization_id = public.current_organization_id());

create policy "members read own promises"
on public.payment_promises for select
using (organization_id = public.current_organization_id());

create policy "members manage own payments"
on public.payments for select
using (organization_id = public.current_organization_id());

create policy "members read own evaluations"
on public.credit_evaluations for select
using (organization_id = public.current_organization_id());

create policy "members read own message events"
on public.message_events for select
using (organization_id = public.current_organization_id());

create policy "members read own audit events"
on public.audit_events for select
using (organization_id = public.current_organization_id());

create policy "administrators read own api clients"
on public.api_clients for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
);

create policy "members read own feature flags"
on public.feature_flags for select
using (
  organization_id is null
  or organization_id = public.current_organization_id()
);

create policy "members read own retention runs"
on public.retention_runs for select
using (organization_id = public.current_organization_id());

create policy "members read own tax connection"
on public.tax_connections for select
using (organization_id = public.current_organization_id());

create policy "members read own tax sync jobs"
on public.tax_sync_jobs for select
using (organization_id = public.current_organization_id());

create policy "members read own staged tax documents"
on public.tax_documents_staging for select
using (organization_id = public.current_organization_id());

create policy "members manage own collection rules"
on public.collection_rules for all
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector')
)
with check (organization_id = public.current_organization_id());

create policy "members manage own tasks"
on public.collection_tasks for all
using (organization_id = public.current_organization_id())
with check (organization_id = public.current_organization_id());

create policy "members manage own disputes"
on public.invoice_disputes for all
using (organization_id = public.current_organization_id())
with check (organization_id = public.current_organization_id());

create policy "members read own bank connection"
on public.bank_connections for select
using (organization_id = public.current_organization_id());

create policy "members read own bank sync jobs"
on public.bank_sync_jobs for select
using (organization_id = public.current_organization_id());

create policy "members read own bank movements"
on public.bank_movements for select
using (organization_id = public.current_organization_id());

create policy "administrators manage payment links"
on public.payment_links for all
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector')
)
with check (organization_id = public.current_organization_id());

create policy "administrators read subscriptions"
on public.subscriptions for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
);

create policy "authenticated members read strategic goals"
on public.strategic_goals for select
to authenticated
using (true);

create policy "authenticated members read strategic snapshots"
on public.strategic_snapshots for select
to authenticated
using (true);

-- La escritura de métricas estratégicas queda reservada al backend administrativo
-- mediante service role, para exigir evidencia antes de publicar avances.
