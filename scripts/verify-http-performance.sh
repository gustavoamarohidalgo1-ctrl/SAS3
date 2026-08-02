#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"

database_name="$(
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
    "select current_database()"
)"
case "$database_name" in
  cobraclaro_scale_*) ;;
  *)
    echo "Refusing HTTP load test: database must start with cobraclaro_scale_." >&2
    exit 1
    ;;
esac

api_port="${API_LOAD_PORT:-43171}"
load_token="${LOAD_TEST_TOKEN:-cobraclaro-local-load-token}"
load_user_id="${LOAD_TEST_USER_ID:-90000000-0000-0000-0000-000000000001}"
if ! [[ "$load_user_id" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]]; then
  echo "LOAD_TEST_USER_ID must be a UUID." >&2
  exit 1
fi
load_api_key="${LOAD_TEST_API_KEY:-}"
generated_api_client_id=""
limited_api_key="${LOAD_TEST_LIMITED_API_KEY:-}"
generated_limited_api_client_id=""

create_test_credential() {
  local credential_name="$1"
  local credential_quota="$2"
  local credential_environment="$3"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atq \
    -c "set role authenticated;
        select set_config(
          'request.jwt.claim.sub', '$load_user_id', false
        );
        select
          (result ->> 'id') || E'\t' || (result ->> 'apiKey')
        from (
          select public.create_api_client(
            '$credential_name',
            array[
              'portfolio:read', 'client-risks:read',
              'invoices:read', 'clients:read'
            ]::public.api_scope[],
            $credential_quota,
            clock_timestamp() + interval '1 hour',
            '$credential_environment',
            'Architecture gate',
            'architecture-gate@cobraclaro.invalid'
          ) as result
        ) created;" \
    | tail -n 1
}

if [ -z "$load_api_key" ]; then
  credential="$(create_test_credential 'HTTP performance gate' 3000 production)"
  IFS=$'\t' read -r generated_api_client_id load_api_key <<<"$credential"
fi
if [ -z "$limited_api_key" ]; then
  credential="$(create_test_credential 'HTTP quota concurrency gate' 10 sandbox)"
  IFS=$'\t' read -r generated_limited_api_client_id limited_api_key \
    <<<"$credential"
fi
if ! [[ "$load_api_key" =~ ^cc_live_[0-9a-f]{12}_[0-9a-f]{64}$ ]]; then
  echo "LOAD_TEST_API_KEY has an invalid format." >&2
  exit 1
fi
if [ -n "$generated_api_client_id" ] && \
   ! [[ "$generated_api_client_id" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo "Generated API client id has an invalid format." >&2
  exit 1
fi
if ! [[ "$limited_api_key" =~ ^cc_live_[0-9a-f]{12}_[0-9a-f]{64}$ ]]; then
  echo "LOAD_TEST_LIMITED_API_KEY has an invalid format." >&2
  exit 1
fi
if [ -n "$generated_limited_api_client_id" ] && \
   ! [[ "$generated_limited_api_client_id" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo "Generated limited API client id has an invalid format." >&2
  exit 1
fi
server_log="$(mktemp /tmp/cobraclaro-http-api.XXXXXX.log)"
server_pid=""

cleanup() {
  if [ -n "$server_pid" ]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  if [ -n "$generated_api_client_id" ]; then
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atq \
      -c "set role authenticated;
          select set_config(
            'request.jwt.claim.sub', '$load_user_id', false
          );
          select public.revoke_api_client('$generated_api_client_id'::uuid);" \
      >/dev/null 2>&1 || true
  fi
  if [ -n "$generated_limited_api_client_id" ]; then
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atq \
      -c "set role authenticated;
          select set_config(
            'request.jwt.claim.sub', '$load_user_id', false
          );
          select public.revoke_api_client(
            '$generated_limited_api_client_id'::uuid
          );" \
      >/dev/null 2>&1 || true
  fi
  case "$server_log" in
    /tmp/cobraclaro-http-api.*.log) rm -f "$server_log" ;;
  esac
}
trap cleanup EXIT

DATABASE_URL="$DATABASE_URL" \
LOAD_TEST_TOKEN="$load_token" \
LOAD_TEST_USER_ID="$load_user_id" \
API_LOAD_PORT="$api_port" \
API_POOL_SIZE="${API_POOL_SIZE:-20}" \
API_STATEMENT_TIMEOUT_MS="${API_STATEMENT_TIMEOUT_MS:-250}" \
  npx tsx scripts/http-read-api-server.ts >"$server_log" 2>&1 &
server_pid="$!"

ready="false"
for _ in $(seq 1 50); do
  if curl -fsS "http://127.0.0.1:${api_port}/health" >/dev/null 2>&1; then
    ready="true"
    break
  fi
  sleep 0.1
done
if [ "$ready" != "true" ]; then
  cat "$server_log" >&2
  echo "HTTP read API did not become ready." >&2
  exit 1
fi

API_BASE_URL="http://127.0.0.1:${api_port}" \
LOAD_TEST_TOKEN="$load_token" \
LOAD_TEST_API_KEY="$load_api_key" \
LOAD_TEST_LIMITED_API_KEY="$limited_api_key" \
HTTP_REQUESTS="${HTTP_REQUESTS:-600}" \
HTTP_CONCURRENCY="${HTTP_CONCURRENCY:-20}" \
HTTP_WARMUP_REQUESTS="${HTTP_WARMUP_REQUESTS:-40}" \
HTTP_P95_THRESHOLD_MS="${HTTP_P95_THRESHOLD_MS:-300}" \
HTTP_P99_THRESHOLD_MS="${HTTP_P99_THRESHOLD_MS:-600}" \
HTTP_REQUEST_TIMEOUT_MS="${HTTP_REQUEST_TIMEOUT_MS:-2000}" \
  npx tsx scripts/http-load-test.ts
