\set ON_ERROR_STOP on

select public.record_dr_drill_evidence(
  :'measurement_source',
  :'requested_environment',
  :'requested_data_region',
  'logical_dump',
  :'requested_incident_at'::timestamptz,
  :'requested_incident_at'::timestamptz,
  :'requested_incident_at'::timestamptz,
  :'requested_service_validated_at'::timestamptz,
  false,
  true,
  true,
  true,
  :'requested_dataset_organization_count'::bigint,
  :'requested_dataset_invoice_count'::bigint,
  :'requested_evidence_url'
);
