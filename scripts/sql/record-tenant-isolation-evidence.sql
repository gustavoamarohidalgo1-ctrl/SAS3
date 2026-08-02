\set ON_ERROR_STOP on

select public.record_tenant_isolation_evidence(
  :'measurement_source',
  :'requested_environment',
  :'requested_data_region',
  :'requested_assessment_id',
  :'requested_policy_digest',
  :'requested_rls_table_count'::integer,
  :'requested_tested_table_count'::integer,
  :'requested_tested_rpc_count'::integer,
  :'requested_tenant_pair_count'::integer,
  :'requested_unauthorized_read_count'::bigint,
  :'requested_unauthorized_write_count'::bigint,
  :'requested_unauthorized_financial_mutation_count'::bigint,
  :'requested_privileged_bypass_reviewed'::boolean,
  :'requested_api_tenant_selector_rejected'::boolean,
  :'requested_evidence_url',
  :'requested_observed_at'::timestamptz
);
