-- migration-mode: expand
-- description: Huella autoritativa de políticas y privilegios multiempresa.

create or replace function public.tenant_isolation_policy_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with tenant_tables as (
    select tables.oid, namespaces.nspname as schema_name,
           tables.relname as table_name, tables.relrowsecurity,
           tables.relforcerowsecurity
    from pg_class tables
    join pg_namespace namespaces on namespaces.oid = tables.relnamespace
    where namespaces.nspname = 'public'
      and tables.relkind in ('r', 'p')
      and exists (
        select 1
        from pg_attribute attributes
        where attributes.attrelid = tables.oid
          and attributes.attname = 'organization_id'
          and attributes.attnum > 0
          and not attributes.attisdropped
      )
  ),
  table_snapshot as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'schema', schema_name,
          'table', table_name,
          'rlsEnabled', relrowsecurity,
          'rlsForced', relforcerowsecurity
        )
        order by schema_name, table_name
      ),
      '[]'::jsonb
    ) as value
    from tenant_tables
  ),
  policy_snapshot as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'schema', tables.schema_name,
          'table', tables.table_name,
          'policy', policies.polname,
          'command', policies.polcmd,
          'permissive', policies.polpermissive,
          'roles', (
            select coalesce(
              jsonb_agg(roles.rolname order by roles.rolname),
              '[]'::jsonb
            )
            from pg_roles roles
            where roles.oid = any(policies.polroles)
          ),
          'using', coalesce(
            pg_get_expr(policies.polqual, policies.polrelid), ''
          ),
          'withCheck', coalesce(
            pg_get_expr(policies.polwithcheck, policies.polrelid), ''
          )
        )
        order by tables.schema_name, tables.table_name, policies.polname
      ),
      '[]'::jsonb
    ) as value
    from pg_policy policies
    join tenant_tables tables on tables.oid = policies.polrelid
  ),
  function_snapshot as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'signature', functions.oid::regprocedure::text,
          'securityDefiner', functions.prosecdef,
          'acl', coalesce(functions.proacl::text, ''),
          'configuration', coalesce(to_jsonb(functions.proconfig), '[]'::jsonb)
        )
        order by functions.oid::regprocedure::text
      ),
      '[]'::jsonb
    ) as value
    from pg_proc functions
    join pg_namespace namespaces on namespaces.oid = functions.pronamespace
    where namespaces.nspname = 'public'
  ),
  snapshot as (
    select jsonb_build_object(
      'tables', table_snapshot.value,
      'policies', policy_snapshot.value,
      'functions', function_snapshot.value
    ) as value
    from table_snapshot, policy_snapshot, function_snapshot
  )
  select jsonb_build_object(
    'policyDigest', encode(digest(snapshot.value::text, 'sha256'), 'hex'),
    'rlsTableCount', jsonb_array_length(snapshot.value -> 'tables'),
    'rlsEnabledTableCount', (
      select count(*) from tenant_tables where relrowsecurity
    ),
    'policyCount', jsonb_array_length(snapshot.value -> 'policies'),
    'functionCount', jsonb_array_length(snapshot.value -> 'functions')
  )
  from snapshot;
$$;

revoke all on function public.tenant_isolation_policy_snapshot()
from public, anon, authenticated;
grant execute on function public.tenant_isolation_policy_snapshot()
to service_role;
