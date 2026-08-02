-- migration-mode: expand
-- description: Sandbox sintético sin acceso a datos financieros autoritativos.

create or replace function public.authorize_read_api_request(
  key_hash_hex text,
  requested_resource text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  api_client record;
  required_scope public.api_scope;
  bucket_start_value timestamptz :=
    date_trunc('minute', clock_timestamp());
  selected_shard smallint;
  initialized_shards integer;
  quota_attempt integer;
  used_requests integer;
begin
  if key_hash_hex !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'unauthorized');
  end if;
  select
    client.id,
    client.organization_id,
    client.actor_id,
    client.scopes,
    client.requests_per_minute,
    client.expires_at,
    client.revoked_at,
    client.environment,
    organization.currency
  into api_client
  from public.api_clients client
  join private.api_client_secrets secret
    on secret.api_client_id = client.id
  join public.profiles actor
    on actor.id = client.actor_id
   and actor.organization_id = client.organization_id
  join public.organizations organization
    on organization.id = client.organization_id
  where secret.secret_hash = decode(key_hash_hex, 'hex');

  if not found
     or api_client.revoked_at is not null
     or api_client.expires_at <= clock_timestamp() then
    return jsonb_build_object('status', 'unauthorized');
  end if;

  required_scope := case requested_resource
    when 'portfolio' then 'portfolio:read'::public.api_scope
    when 'client-risks' then 'client-risks:read'::public.api_scope
    when 'invoices' then 'invoices:read'::public.api_scope
    when 'clients' then 'clients:read'::public.api_scope
    else null
  end;
  if required_scope is null then
    return jsonb_build_object(
      'status', 'not_found',
      'apiEnvironment', api_client.environment,
      'currency', api_client.currency
    );
  end if;
  if not required_scope = any(api_client.scopes) then
    return jsonb_build_object(
      'status', 'forbidden',
      'apiClientId', api_client.id,
      'apiEnvironment', api_client.environment,
      'currency', api_client.currency
    );
  end if;

  insert into private.api_request_buckets (
    api_client_id, bucket_start, shard, request_count
  )
  select api_client.id, bucket_start_value, shard, 0
  from generate_series(0, 31) as shard
  on conflict (api_client_id, bucket_start, shard) do nothing;
  get diagnostics initialized_shards = row_count;

  if initialized_shards > 0 then
    update public.api_clients
    set last_used_at = clock_timestamp()
    where id = api_client.id;
  end if;

  for quota_attempt in 1..50 loop
    selected_shard := null;
    select bucket.shard
    into selected_shard
    from private.api_request_buckets bucket
    where bucket.api_client_id = api_client.id
      and bucket.bucket_start = bucket_start_value
      and bucket.request_count < (
        api_client.requests_per_minute / 32
        + case
            when bucket.shard < api_client.requests_per_minute % 32 then 1
            else 0
          end
      )
    order by bucket.request_count, bucket.shard
    for update skip locked
    limit 1;
    exit when selected_shard is not null;

    select coalesce(sum(bucket.request_count), 0)
    into used_requests
    from private.api_request_buckets bucket
    where bucket.api_client_id = api_client.id
      and bucket.bucket_start = bucket_start_value;
    exit when used_requests >= api_client.requests_per_minute;
    perform pg_sleep(0.002);
  end loop;

  if selected_shard is not null then
    update private.api_request_buckets
    set request_count = request_count + 1
    where api_client_id = api_client.id
      and bucket_start = bucket_start_value
      and shard = selected_shard;
  end if;
  select coalesce(sum(bucket.request_count), 0)
  into used_requests
  from private.api_request_buckets bucket
  where bucket.api_client_id = api_client.id
    and bucket.bucket_start = bucket_start_value;

  if selected_shard is null then
    return jsonb_build_object(
      'status', 'rate_limited',
      'apiClientId', api_client.id,
      'apiEnvironment', api_client.environment,
      'currency', api_client.currency,
      'rateLimit', jsonb_build_object(
        'limit', api_client.requests_per_minute,
        'remaining', 0,
        'resetAt', bucket_start_value + interval '1 minute'
      )
    );
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'apiClientId', api_client.id,
    'apiEnvironment', api_client.environment,
    'currency', api_client.currency,
    'rateLimit', jsonb_build_object(
      'limit', api_client.requests_per_minute,
      'remaining', api_client.requests_per_minute - used_requests,
      'resetAt', bucket_start_value + interval '1 minute'
    )
  );
end;
$$;

create or replace function public.execute_authorized_read_api_request(
  requested_api_client_id uuid,
  requested_resource text,
  request_args jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  api_client record;
  required_scope public.api_scope;
  response_data jsonb;
begin
  select
    client.id,
    client.actor_id,
    client.scopes,
    client.environment
  into api_client
  from public.api_clients client
  join public.profiles actor
    on actor.id = client.actor_id
   and actor.organization_id = client.organization_id
  where client.id = requested_api_client_id
    and client.revoked_at is null
    and client.expires_at > clock_timestamp();
  if not found then
    return jsonb_build_object('status', 'unauthorized');
  end if;

  required_scope := case requested_resource
    when 'portfolio' then 'portfolio:read'::public.api_scope
    when 'client-risks' then 'client-risks:read'::public.api_scope
    when 'invoices' then 'invoices:read'::public.api_scope
    when 'clients' then 'clients:read'::public.api_scope
    else null
  end;
  if required_scope is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not required_scope = any(api_client.scopes) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if api_client.environment <> 'production' then
    return jsonb_build_object(
      'status', 'sandbox',
      'apiClientId', api_client.id,
      'apiEnvironment', api_client.environment
    );
  end if;

  perform set_config('request.jwt.claim.sub', api_client.actor_id::text, true);
  response_data := case requested_resource
    when 'portfolio' then public.portfolio_summary()
    when 'client-risks' then public.client_risk_summary()
    when 'invoices' then public.search_invoice_page(
      coalesce(request_args ->> 'search_text', ''),
      coalesce(request_args ->> 'status_filter', 'all'),
      (request_args ->> 'cursor_due_at')::date,
      (request_args ->> 'cursor_id')::uuid,
      coalesce((request_args ->> 'page_size')::integer, 50)
    )
    when 'clients' then public.search_client_page(
      coalesce(request_args ->> 'search_text', ''),
      request_args ->> 'cursor_name_key',
      (request_args ->> 'cursor_id')::uuid,
      coalesce((request_args ->> 'page_size')::integer, 24)
    )
  end;

  return jsonb_build_object(
    'status', 'ok',
    'data', response_data
  );
end;
$$;
