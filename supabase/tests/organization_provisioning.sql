\set ON_ERROR_STOP on

begin;

insert into auth.users (id)
values
  ('77000000-0000-0000-0000-000000000001'),
  ('77000000-0000-0000-0000-000000000002'),
  ('77000000-0000-0000-0000-000000000003');

set local role service_role;

do $$
declare
  rejected boolean := false;
begin
  begin
    perform public.provision_organization(
      'provision-missing-region',
      'Empresa sin región',
      'PE',
      '20111111111',
      '77000000-0000-0000-0000-000000000001',
      'Propietaria Inicial'
    );
  exception when others then
    rejected := true;
  end;
  if not rejected then
    raise exception 'Se aprovisionó un tenant sin identidad regional.';
  end if;
end
$$;

select public.configure_deployment_identity(
  'production', 'south-america-west', 'provisioning-south-v1'
);

do $$
declare
  result jsonb;
  replay jsonb;
  organization_id_value uuid;
  conflict_rejected boolean := false;
  duplicate_tax_rejected boolean := false;
  missing_owner_rejected boolean := false;
begin
  result := public.provision_organization(
    'provision-pe-0001',
    '  Distribuidora Regional  ',
    'PE',
    '20-111-111-111',
    '77000000-0000-0000-0000-000000000001',
    '  Propietaria Inicial  '
  );
  organization_id_value := (result ->> 'organizationId')::uuid;
  if (result ->> 'duplicate')::boolean
     or result ->> 'countryCode' <> 'PE'
     or result ->> 'currency' <> 'PEN'
     or result ->> 'timezone' <> 'America/Lima'
     or result ->> 'dataRegion' <> 'south-america-west' then
    raise exception 'El resultado de aprovisionamiento es incorrecto: %.',
      result;
  end if;

  replay := public.provision_organization(
    'provision-pe-0001',
    'Distribuidora Regional',
    'PE',
    '20-111-111-111',
    '77000000-0000-0000-0000-000000000001',
    'Propietaria Inicial'
  );
  if not (replay ->> 'duplicate')::boolean
     or (replay ->> 'organizationId')::uuid <> organization_id_value
     or replay ->> 'currency' <> 'PEN'
     or replay ->> 'timezone' <> 'America/Lima' then
    raise exception 'El replay no fue idempotente: %.', replay;
  end if;

  begin
    perform public.provision_organization(
      'provision-pe-0001',
      'Otra empresa',
      'PE',
      '20999999999',
      '77000000-0000-0000-0000-000000000002',
      'Otro Propietario'
    );
  exception when others then
    conflict_rejected := true;
  end;
  if not conflict_rejected then
    raise exception 'Una clave idempotente aceptó otra solicitud.';
  end if;

  begin
    perform public.provision_organization(
      'provision-pe-0002',
      'Duplicada fiscal',
      'PE',
      '20111111111',
      '77000000-0000-0000-0000-000000000002',
      'Otro Propietario'
    );
  exception when others then
    duplicate_tax_rejected := true;
  end;
  if not duplicate_tax_rejected then
    raise exception 'Se duplicó un identificador fiscal normalizado.';
  end if;

  begin
    perform public.provision_organization(
      'provision-pe-0003',
      'Sin usuario',
      'PE',
      '20222222222',
      '77000000-0000-0000-0000-000000000099',
      'Usuario Inexistente'
    );
  exception when others then
    missing_owner_rejected := true;
  end;
  if not missing_owner_rejected then
    raise exception 'Se aprovisionó un propietario inexistente.';
  end if;
end
$$;

reset role;

do $$
declare
  organization_id_value uuid;
  record_mutation_rejected boolean := false;
begin
  select organization_id
  into strict organization_id_value
  from private.organization_provisioning_records
  where idempotency_key = 'provision-pe-0001';

  if not exists (
    select 1
    from public.organizations
    where id = organization_id_value
      and name = 'Distribuidora Regional'
      and country_code = 'PE'
      and tax_id = '20-111-111-111'
      and tax_id_normalized = '20111111111'
      and currency = 'PEN'
      and timezone = 'America/Lima'
      and data_region = 'south-america-west'
  ) or not exists (
    select 1
    from public.profiles
    where id = '77000000-0000-0000-0000-000000000001'
      and organization_id = organization_id_value
      and full_name = 'Propietaria Inicial'
      and role = 'owner'
  ) then
    raise exception 'El tenant y propietario no se crearon atómicamente.';
  end if;

  if (
    select count(*)
    from private.organization_provisioning_records
    where organization_id = organization_id_value
  ) <> 1 or (
    select count(*)
    from public.audit_events
    where organization_id = organization_id_value
      and entity_type = 'organization'
      and action = 'provisioned'
  ) <> 1 or (
    select count(*)
    from public.outbox_events
    where organization_id = organization_id_value
      and event_type = 'organization.provisioned'
      and event_version = 1
      and payload = jsonb_build_object(
        'countryCode', 'PE',
        'currency', 'PEN',
        'dataRegion', 'south-america-west'
      )
  ) <> 1 then
    raise exception 'El replay duplicó registro, auditoría o Outbox.';
  end if;

  if exists (
    select 1
    from public.audit_events
    where organization_id = organization_id_value
      and (
        metadata ? 'taxId'
        or metadata ? 'name'
        or metadata ? 'ownerUserId'
      )
  ) then
    raise exception 'La auditoría de provisioning contiene PII innecesaria.';
  end if;

  begin
    update private.organization_provisioning_records
    set request_hash = repeat('0', 64)
    where organization_id = organization_id_value;
  exception when others then
    record_mutation_rejected := true;
  end;
  if not record_mutation_rejected then
    raise exception 'El registro de provisioning pudo modificarse.';
  end if;
end
$$;

update public.country_packs set enabled = true where country_code = 'MX';
set local role service_role;

do $$
declare
  cross_region_rejected boolean := false;
begin
  begin
    perform public.provision_organization(
      'provision-mx-0001',
      'Empresa México',
      'MX',
      'MXA010101AAA',
      '77000000-0000-0000-0000-000000000003',
      'Propietaria México'
    );
  exception when check_violation then
    cross_region_rejected := true;
  end;
  if not cross_region_rejected then
    raise exception 'El provisioning eligió una región cruzada.';
  end if;
end
$$;

reset role;

do $$
begin
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_table_privilege(
       'authenticated',
       'private.organization_provisioning_records',
       'SELECT'
     )
     or has_function_privilege(
       'authenticated',
       'public.provision_organization(text,text,text,text,uuid,text)',
       'EXECUTE'
     )
     or has_table_privilege(
       'service_role',
       'private.organization_provisioning_records',
       'INSERT'
     )
     or not has_function_privilege(
       'service_role',
       'public.provision_organization(text,text,text,text,uuid,text)',
       'EXECUTE'
     ) then
    raise exception 'Los permisos de provisioning son incorrectos.';
  end if;
end
$$;

rollback;
