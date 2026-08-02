\set ON_ERROR_STOP on

select public.record_infrastructure_topology_evidence(
  :'measurement_source',
  :'requested_environment',
  :'requested_data_region',
  :'requested_attestation_id',
  :'requested_topology_digest',
  :'requested_compute_provider',
  :'requested_database_provider',
  :'requested_api_zone_count'::integer,
  :'requested_database_zone_count'::integer,
  :'requested_load_balancer_health_verified'::boolean,
  :'requested_database_ha_verified'::boolean,
  :'requested_pitr_enabled'::boolean,
  :'requested_backups_encrypted'::boolean,
  :'requested_private_networking_enabled'::boolean,
  :'requested_secrets_region_scoped'::boolean,
  :'requested_data_residency_verified'::boolean,
  :'requested_evidence_url',
  :'requested_observed_at'::timestamptz
);
