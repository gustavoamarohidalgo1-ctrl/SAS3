\set ON_ERROR_STOP on

select public.record_release_evidence(
  :'measurement_source',
  :'requested_environment',
  :'requested_data_region',
  :'requested_release_id',
  :'requested_previous_artifact_digest',
  :'requested_candidate_artifact_digest',
  :'requested_deployment_strategy',
  :'requested_migration_mode',
  :'requested_probe_started_at'::timestamptz,
  :'requested_deployment_started_at'::timestamptz,
  :'requested_deployment_completed_at'::timestamptz,
  :'requested_probe_ended_at'::timestamptz,
  :'requested_request_count'::bigint,
  :'requested_successful_request_count'::bigint,
  :'requested_failed_request_count'::bigint,
  :'requested_p50_ms'::numeric,
  :'requested_p95_ms'::numeric,
  :'requested_p99_ms'::numeric,
  :'requested_interruption_seconds'::numeric,
  :'requested_max_consecutive_failures'::integer,
  :'requested_smoke_verified'::boolean,
  :'requested_backward_compatibility_verified'::boolean,
  :'requested_rollback_verified'::boolean,
  :'requested_evidence_url'
);
