\set ON_ERROR_STOP on

select public.record_provider_credential_evidence(
  :'measurement_source',
  :'requested_environment',
  :'requested_data_region',
  :'requested_attestation_id',
  :'requested_evidence_digest',
  :'requested_broker_provider',
  :'requested_key_store_provider',
  :'requested_workload_identity_provider',
  :'requested_broker_region_scoped'::boolean,
  :'requested_workload_identity_verified'::boolean,
  :'requested_cross_organization_denied'::boolean,
  :'requested_cross_region_denied'::boolean,
  :'requested_previous_version_revoked'::boolean,
  :'requested_audit_redaction_verified'::boolean,
  :'requested_bank_previous_version_sha256',
  :'requested_bank_active_version_sha256',
  :'requested_bank_rotated_at'::timestamptz,
  :'requested_bank_active_expires_at'::timestamptz,
  :'requested_tax_previous_version_sha256',
  :'requested_tax_active_version_sha256',
  :'requested_tax_rotated_at'::timestamptz,
  :'requested_tax_active_expires_at'::timestamptz,
  :'requested_evidence_url',
  :'requested_observed_at'::timestamptz
);
