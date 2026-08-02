\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_deployment_placement('production');
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or evaluation ->> 'reason' <> 'deployment_identity_missing' then
    raise exception 'Un despliegue sin identidad afirmó colocación: %.',
      evaluation;
  end if;
end
$$;

reset role;

insert into public.organizations (
  id, name, country_code, tax_id, currency, timezone, data_region
)
values (
  '66000000-0000-0000-0000-000000000001',
  'North before identity', 'MX', 'MX-PLACEMENT-001', 'MXN',
  'America/Mexico_City', 'north-america'
);

set local role service_role;

do $$
declare
  rejected boolean := false;
begin
  begin
    perform public.configure_deployment_identity(
      'production', 'south-america-west', 'south-production-v1'
    );
  exception when others then
    rejected := true;
  end;
  if not rejected then
    raise exception 'Se configuró identidad sobre organizaciones cruzadas.';
  end if;
end
$$;

reset role;
delete from public.organizations
where id = '66000000-0000-0000-0000-000000000001';
set local role service_role;

do $$
declare
  result jsonb;
  evaluation jsonb;
  conflict_rejected boolean := false;
begin
  result := public.configure_deployment_identity(
    'production', 'south-america-west', 'south-production-v1'
  );
  if (result ->> 'duplicate')::boolean
     or result ->> 'dataRegion' <> 'south-america-west' then
    raise exception 'La identidad inicial es incorrecta: %.', result;
  end if;
  result := public.configure_deployment_identity(
    'production', 'south-america-west', 'south-production-v1'
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La configuración idempotente creó otra identidad.';
  end if;
  begin
    perform public.configure_deployment_identity(
      'production', 'north-america', 'north-production-v1'
    );
  exception when others then
    conflict_rejected := true;
  end;
  if not conflict_rejected then
    raise exception 'La identidad regional pudo reemplazarse.';
  end if;
  evaluation := public.evaluate_deployment_placement('production');
  if evaluation ->> 'status' <> 'healthy'
     or evaluation ->> 'dataRegion' <> 'south-america-west'
     or (evaluation ->> 'misplacedOrganizationCount')::bigint <> 0 then
    raise exception 'La colocación saludable es incorrecta: %.', evaluation;
  end if;
end
$$;

reset role;

insert into public.organizations (
  id, name, country_code, tax_id, currency, timezone, data_region
)
values (
  '66000000-0000-0000-0000-000000000002',
  'South allowed', 'PE', 'PE-PLACEMENT-002', 'PEN',
  'America/Lima', 'south-america-west'
);

do $$
declare
  insert_rejected boolean := false;
  update_rejected boolean := false;
  mutation_rejected boolean := false;
begin
  begin
    insert into public.organizations (
      id, name, country_code, tax_id, currency, timezone, data_region
    )
    values (
      '66000000-0000-0000-0000-000000000003',
      'North rejected', 'MX', 'MX-PLACEMENT-003', 'MXN',
      'America/Mexico_City', 'north-america'
    );
  exception when check_violation then
    insert_rejected := true;
  end;
  if not insert_rejected then
    raise exception 'El trigger aceptó una organización de otra región.';
  end if;

  begin
    update public.organizations
    set country_code = 'MX',
        tax_id = 'MX-PLACEMENT-002',
        currency = 'MXN',
        timezone = 'America/Mexico_City',
        data_region = 'north-america'
    where id = '66000000-0000-0000-0000-000000000002';
  exception when check_violation then
    update_rejected := true;
  end;
  if not update_rejected then
    raise exception 'Una organización pudo migrar de región directamente.';
  end if;

  begin
    update private.deployment_identity
    set deployment_id = 'tampered';
  exception when others then
    mutation_rejected := true;
  end;
  if not mutation_rejected then
    raise exception 'La identidad regional pudo modificarse.';
  end if;
end
$$;

do $$
begin
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_table_privilege(
       'authenticated', 'private.deployment_identity', 'SELECT'
     )
     or has_function_privilege(
       'authenticated',
       'public.configure_deployment_identity(text,text,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.evaluate_deployment_placement(text)',
       'EXECUTE'
     )
     or has_table_privilege(
       'service_role', 'private.deployment_identity', 'INSERT'
     )
     or not has_function_privilege(
       'service_role',
       'public.configure_deployment_identity(text,text,text)',
       'EXECUTE'
     )
     or not has_function_privilege(
       'service_role',
       'public.evaluate_deployment_placement(text)',
       'EXECUTE'
     ) then
    raise exception 'Los permisos de identidad regional son incorrectos.';
  end if;
end
$$;

rollback;
