\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_provider_credential_readiness(
    'production', clock_timestamp(), interval '1 day'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 2 then
    raise exception 'La ausencia de evidencia afirmó preparación: %.',
      evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '10 minutes';
  result jsonb;
  evaluation jsonb;
  conflict_blocked boolean := false;
begin
  result := public.record_provider_credential_evidence(
    'credential-pipeline-ci', 'production', 'south-america-west',
    'credential-attestation-1', repeat('a', 64),
    'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
    true, true, true, true, true, true,
    repeat('b', 64), repeat('c', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    repeat('d', 64), repeat('e', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    'https://evidence.example/credentials/south', observed
  );
  if (result ->> 'duplicate')::boolean
     or not (result ->> 'objectivesMet')::boolean then
    raise exception 'El registro sur no es saludable: %.', result;
  end if;

  result := public.record_provider_credential_evidence(
    'credential-pipeline-ci', 'production', 'south-america-west',
    'credential-attestation-1', repeat('a', 64),
    'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
    true, true, true, true, true, true,
    repeat('b', 64), repeat('c', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    repeat('d', 64), repeat('e', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    'https://evidence.example/credentials/south', observed
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La reingesta creó otra evidencia.';
  end if;

  begin
    perform public.record_provider_credential_evidence(
      'credential-pipeline-ci', 'production', 'south-america-west',
      'credential-attestation-1', repeat('a', 64),
      'another-broker-v1', 'regional-kms-v1', 'oidc-workload-v1',
      true, true, true, true, true, true,
      repeat('b', 64), repeat('c', 64),
      observed - interval '1 hour', observed + interval '1 hour',
      repeat('d', 64), repeat('e', 64),
      observed - interval '1 hour', observed + interval '1 hour',
      'https://evidence.example/credentials/south', observed
    );
  exception when others then
    conflict_blocked := true;
  end;
  if not conflict_blocked then
    raise exception 'La identidad aceptó evidencia conflictiva.';
  end if;

  evaluation := public.evaluate_provider_credential_readiness(
    'production', clock_timestamp(), interval '1 day'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 1 then
    raise exception 'Una región afirmó cobertura productiva: %.', evaluation;
  end if;

  perform public.record_provider_credential_evidence(
    'credential-pipeline-ci', 'production', 'north-america',
    'credential-attestation-1', repeat('a', 64),
    'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
    true, true, true, true, true, true,
    repeat('f', 64), repeat('1', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    repeat('2', 64), repeat('3', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    'https://evidence.example/credentials/north', observed
  );
  evaluation := public.evaluate_provider_credential_readiness(
    'production', clock_timestamp(), interval '1 day'
  );
  if evaluation ->> 'status' <> 'healthy'
     or not (evaluation ->> 'consistentEvidence')::boolean then
    raise exception 'La atestación completa no quedó saludable: %.',
      evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '1 minute';
  evaluation jsonb;
begin
  perform public.record_provider_credential_evidence(
    'credential-pipeline-ci', 'production', 'south-america-west',
    'credential-attestation-breach', repeat('4', 64),
    'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
    true, true, true, false, true, true,
    repeat('5', 64), repeat('6', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    repeat('7', 64), repeat('8', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    'https://evidence.example/credentials/breach-south', observed
  );
  perform public.record_provider_credential_evidence(
    'credential-pipeline-ci', 'production', 'north-america',
    'credential-attestation-breach', repeat('4', 64),
    'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
    true, true, true, true, true, true,
    repeat('9', 64), repeat('a', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    repeat('b', 64), repeat('c', 64),
    observed - interval '1 hour', observed + interval '1 hour',
    'https://evidence.example/credentials/breach-north', observed
  );
  evaluation := public.evaluate_provider_credential_readiness(
    'production', clock_timestamp(), interval '1 day'
  );
  if evaluation ->> 'status' <> 'breached' then
    raise exception 'Una violación interregional no abrió brecha: %.',
      evaluation;
  end if;
end
$$;

reset role;

do $$
declare
  mutation_blocked boolean := false;
  sensitive_columns integer;
begin
  begin
    update private.provider_credential_evidence
    set broker_provider = 'tampered-provider-v1';
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'La evidencia de credenciales pudo modificarse.';
  end if;

  select count(*) into sensitive_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name = 'provider_credential_evidence'
    and column_name in (
      'organization_id', 'user_id', 'client_id', 'token', 'secret',
      'credential_value', 'request_body', 'response_body'
    );
  if sensitive_columns <> 0 then
    raise exception 'La tabla de evidencia contiene secretos o PII.';
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.evaluate_provider_credential_readiness(text,timestamp with time zone,interval)',
       'EXECUTE'
     ) then
    raise exception 'authenticated accede a evidencia de credenciales.';
  end if;
end
$$;

set local role service_role;
do $$
declare
  unsafe_url_blocked boolean := false;
begin
  begin
    perform public.record_provider_credential_evidence(
      'credential-pipeline-ci', 'production', 'south-america-west',
      'unsafe-url', repeat('d', 64),
      'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
      true, true, true, true, true, true,
      repeat('1', 64), repeat('2', 64),
      clock_timestamp() - interval '1 hour',
      clock_timestamp() + interval '1 hour',
      repeat('3', 64), repeat('4', 64),
      clock_timestamp() - interval '1 hour',
      clock_timestamp() + interval '1 hour',
      'https://evidence.example/item?token=forbidden',
      clock_timestamp()
    );
  exception when others then
    unsafe_url_blocked := true;
  end;
  if not unsafe_url_blocked then
    raise exception 'Se almacenó una URL de evidencia con query.';
  end if;
end
$$;
reset role;

insert into private.provider_credential_evidence (
  source, environment, data_region, attestation_id, evidence_digest,
  broker_provider, key_store_provider, workload_identity_provider,
  broker_region_scoped, workload_identity_verified,
  cross_organization_denied, cross_region_denied,
  previous_version_revoked, audit_redaction_verified,
  bank_previous_version_sha256, bank_active_version_sha256,
  bank_rotated_at, bank_active_expires_at,
  tax_previous_version_sha256, tax_active_version_sha256,
  tax_rotated_at, tax_active_expires_at, evidence_url, observed_at
) values (
  'credential-retention-ci', 'staging', 'south-america-west',
  'credential-retention', repeat('e', 64),
  'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
  true, true, true, true, true, true,
  repeat('1', 64), repeat('2', 64),
  clock_timestamp() - interval '2556 days 1 hour',
  clock_timestamp() - interval '2556 days' + interval '1 hour',
  repeat('3', 64), repeat('4', 64),
  clock_timestamp() - interval '2556 days 1 hour',
  clock_timestamp() - interval '2556 days' + interval '1 hour',
  'ci://credentials/retention',
  clock_timestamp() - interval '2556 days'
);

set local role service_role;
do $$
begin
  if public.purge_provider_credential_evidence(
    clock_timestamp() - interval '2555 days'
  ) <> 1 then
    raise exception 'La retención no eliminó la evidencia vencida.';
  end if;
end
$$;

rollback;
