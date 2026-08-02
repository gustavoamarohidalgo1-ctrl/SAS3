\set ON_ERROR_STOP on

select public.record_dr_drill_evidence(
  :'measurement_source',
  :'requested_environment',
  :'requested_data_region',
  :'requested_recovery_mode',
  :'requested_incident_at'::timestamptz,
  :'requested_recovery_point_at'::timestamptz,
  :'requested_recovery_started_at'::timestamptz,
  :'requested_service_validated_at'::timestamptz,
  :'requested_backup_encrypted'::boolean,
  :'requested_integrity_verified'::boolean,
  :'requested_isolation_verified'::boolean,
  :'requested_application_smoke_verified'::boolean,
  :'requested_dataset_organization_count'::bigint,
  :'requested_dataset_invoice_count'::bigint,
  :'requested_evidence_url'
);
