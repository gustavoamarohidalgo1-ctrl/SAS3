-- migration-mode: expand
-- description: Aprovisionamiento regional, idempotente y auditable de tenants.

alter table public.organizations
add column tax_id_normalized text generated always as (
  public.normalize_tax_identifier(tax_id)
) stored;

alter table public.organizations
add constraint organizations_tax_id_normalized_present
check (tax_id_normalized is not null) not valid;

create unique index organizations_country_tax_id_normalized_unique
on public.organizations (country_code, tax_id_normalized);

create table private.organization_provisioning_records (
  idempotency_key text primary key
    check (idempotency_key ~ '^[a-z0-9][a-z0-9._-]{7,127}$'),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  organization_id uuid not null unique
    references public.organizations(id) on delete restrict,
  country_code text not null references public.country_packs(country_code),
  data_region text not null
    check (data_region in ('south-america-west', 'north-america')),
  created_at timestamptz not null default clock_timestamp()
);

revoke all on private.organization_provisioning_records
from public, anon, authenticated, service_role;

create or replace function private.protect_organization_provisioning_record()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  raise exception 'El registro de aprovisionamiento es inmutable.';
end;
$$;

create trigger organization_provisioning_records_are_immutable
before update or delete on private.organization_provisioning_records
for each row
execute function private.protect_organization_provisioning_record();

create or replace function public.provision_organization(
  requested_idempotency_key text,
  requested_name text,
  requested_country_code text,
  requested_tax_id text,
  requested_owner_user_id uuid,
  requested_owner_full_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, auth
as $$
declare
  deployment private.deployment_identity%rowtype;
  country public.country_packs%rowtype;
  existing private.organization_provisioning_records%rowtype;
  organization_id_value uuid := gen_random_uuid();
  normalized_name text := trim(requested_name);
  normalized_tax_id text :=
    public.normalize_tax_identifier(requested_tax_id);
  normalized_owner_name text := trim(requested_owner_full_name);
  request_hash_value text;
begin
  if requested_idempotency_key
       !~ '^[a-z0-9][a-z0-9._-]{7,127}$' then
    raise exception 'La clave de idempotencia no es válida.';
  end if;
  if normalized_name is null
     or length(normalized_name) not between 3 and 200 then
    raise exception 'El nombre de la organización no es válido.';
  end if;
  if normalized_tax_id is null
     or length(normalized_tax_id) not between 3 and 100 then
    raise exception 'El identificador fiscal no es válido.';
  end if;
  if requested_owner_user_id is null
     or normalized_owner_name is null
     or length(normalized_owner_name) not between 3 and 150 then
    raise exception 'El propietario inicial no es válido.';
  end if;

  select *
  into deployment
  from private.deployment_identity
  where singleton;
  if not found then
    raise exception 'El deployment no tiene identidad regional.';
  end if;

  select *
  into country
  from public.country_packs
  where country_code = requested_country_code
    and enabled;
  if not found then
    raise exception 'El paquete de país no está habilitado.';
  end if;
  if country.data_region <> deployment.data_region then
    raise exception
      'El país pertenece a %, pero este deployment opera en %.',
      country.data_region, deployment.data_region
      using errcode = '23514';
  end if;

  request_hash_value := encode(
    digest(
      convert_to(
        jsonb_build_object(
          'name', normalized_name,
          'countryCode', country.country_code,
          'taxIdNormalized', normalized_tax_id,
          'ownerUserId', requested_owner_user_id,
          'ownerFullName', normalized_owner_name
        )::text,
        'utf8'
      ),
      'sha256'
    ),
    'hex'
  );

  perform pg_advisory_xact_lock(
    hashtextextended(
      'cobraclaro.provision.key.' || requested_idempotency_key, 0
    )
  );
  select *
  into existing
  from private.organization_provisioning_records
  where idempotency_key = requested_idempotency_key;
  if found then
    if existing.request_hash <> request_hash_value then
      raise exception
        'La clave de idempotencia ya corresponde a otra solicitud.';
    end if;
    return jsonb_build_object(
      'organizationId', existing.organization_id,
      'countryCode', existing.country_code,
      'currency', country.default_currency,
      'timezone', country.default_timezone,
      'dataRegion', existing.data_region,
      'duplicate', true,
      'provisionedAt', existing.created_at
    );
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'cobraclaro.provision.tax.' || country.country_code || '.'
        || normalized_tax_id,
      0
    )
  );
  if exists (
    select 1
    from public.organizations
    where country_code = country.country_code
      and tax_id_normalized = normalized_tax_id
  ) then
    raise exception 'Ya existe una organización con ese identificador fiscal.';
  end if;
  if not exists (
    select 1 from auth.users where id = requested_owner_user_id
  ) then
    raise exception 'El usuario propietario no existe.';
  end if;
  if exists (
    select 1 from public.profiles where id = requested_owner_user_id
  ) then
    raise exception 'El usuario propietario ya pertenece a una organización.';
  end if;

  insert into public.organizations (
    id, name, country_code, tax_id, currency, timezone, data_region
  )
  values (
    organization_id_value, normalized_name, country.country_code,
    trim(requested_tax_id), country.default_currency,
    country.default_timezone, country.data_region
  );
  insert into public.profiles (
    id, organization_id, full_name, role
  )
  values (
    requested_owner_user_id, organization_id_value,
    normalized_owner_name, 'owner'
  );
  insert into private.organization_provisioning_records (
    idempotency_key, request_hash, organization_id,
    country_code, data_region
  )
  values (
    requested_idempotency_key, request_hash_value, organization_id_value,
    country.country_code, country.data_region
  );
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  )
  values (
    organization_id_value, requested_owner_user_id,
    'organization', organization_id_value, 'provisioned',
    jsonb_build_object(
      'countryCode', country.country_code,
      'currency', country.default_currency,
      'dataRegion', country.data_region
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id,
    event_type, event_version, payload
  )
  values (
    organization_id_value, 'organization', organization_id_value,
    'organization.provisioned', 1,
    jsonb_build_object(
      'countryCode', country.country_code,
      'currency', country.default_currency,
      'dataRegion', country.data_region
    )
  );

  return jsonb_build_object(
    'organizationId', organization_id_value,
    'countryCode', country.country_code,
    'currency', country.default_currency,
    'timezone', country.default_timezone,
    'dataRegion', country.data_region,
    'duplicate', false,
    'provisionedAt', clock_timestamp()
  );
end;
$$;

revoke all on function public.provision_organization(
  text, text, text, text, uuid, text
) from public, anon, authenticated;
grant execute on function public.provision_organization(
  text, text, text, text, uuid, text
) to service_role;
