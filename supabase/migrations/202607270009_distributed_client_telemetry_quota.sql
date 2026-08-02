-- migration-mode: expand
-- description: Cuota distribuida y acotada para telemetría autenticada.

create table private.client_telemetry_rate_limits (
  actor_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 21),
  updated_at timestamptz not null default clock_timestamp(),
  check (window_started_at = date_trunc('minute', window_started_at))
);

create or replace function public.consume_client_telemetry_quota()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, private
as $$
declare
  quota_limit constant integer := 20;
  current_actor_id uuid := auth.uid();
  current_window timestamptz := date_trunc('minute', clock_timestamp());
  consumed integer;
begin
  if current_actor_id is null then
    raise exception 'Se requiere una sesión autenticada.'
      using errcode = '28000';
  end if;

  insert into private.client_telemetry_rate_limits (
    actor_id, window_started_at, request_count, updated_at
  )
  values (current_actor_id, current_window, 1, clock_timestamp())
  on conflict (actor_id) do update
  set
    window_started_at = excluded.window_started_at,
    request_count = case
      when client_telemetry_rate_limits.window_started_at =
           excluded.window_started_at
        then least(client_telemetry_rate_limits.request_count + 1, 21)
      else 1
    end,
    updated_at = clock_timestamp()
  returning request_count into consumed;

  return jsonb_build_object(
    'allowed', consumed <= quota_limit,
    'limit', quota_limit,
    'remaining', greatest(quota_limit - consumed, 0),
    'resetAt', current_window + interval '1 minute'
  );
end;
$$;

revoke all on function public.consume_client_telemetry_quota()
from public, anon;
grant execute on function public.consume_client_telemetry_quota()
to authenticated;
