#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL es obligatorio}"

database_name="$(psql "$DATABASE_URL" -XAtqc 'select current_database()')"
if [[ "$database_name" != cobraclaro_quota_* ]]; then
  echo "Use una base desechable con prefijo cobraclaro_quota_." >&2
  exit 1
fi

actor_id="34000000-0000-0000-0000-000000000099"
attempts=50
expected_allowed=20
result_directory="$(mktemp -d /tmp/cobraclaro-quota-results.XXXXXX)"

cleanup() {
  case "$result_directory" in
    /tmp/cobraclaro-quota-results.*)
      rm -rf "$result_directory"
      ;;
  esac
}
trap cleanup EXIT

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -q \
  -c "insert into auth.users (id) values ('$actor_id');"

pids=()
for attempt in $(seq 1 "$attempts"); do
  (
    psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 \
      -c "select set_config('request.jwt.claim.sub', '$actor_id', false);" \
      -c "set role authenticated;" \
      -c "select (public.consume_client_telemetry_quota() ->> 'allowed')::boolean;" \
      | tail -n 1 >"$result_directory/$attempt"
  ) &
  pids+=("$!")
done

for pid in "${pids[@]}"; do
  wait "$pid"
done

allowed="$(find "$result_directory" -type f -exec grep -l '^t$' {} + | wc -l | tr -d ' ')"
rejected="$(find "$result_directory" -type f -exec grep -l '^f$' {} + | wc -l | tr -d ' ')"
invalid="$(find "$result_directory" -type f ! -exec grep -Eq '^[tf]$' {} \; -print | wc -l | tr -d ' ')"
stored="$(
  psql "$DATABASE_URL" -XAtqc \
    "select request_count
     from private.client_telemetry_rate_limits
     where actor_id = '$actor_id';"
)"
rows="$(
  psql "$DATABASE_URL" -XAtqc \
    "select count(*)
     from private.client_telemetry_rate_limits
     where actor_id = '$actor_id';"
)"

if [[ "$allowed" != "$expected_allowed" ||
      "$rejected" != "$((attempts - expected_allowed))" ||
      "$invalid" != "0" ||
      "$stored" != "21" ||
      "$rows" != "1" ]]; then
  printf \
    'Cuota concurrente inválida: allowed=%s rejected=%s invalid=%s stored=%s rows=%s\n' \
    "$allowed" "$rejected" "$invalid" "$stored" "$rows" >&2
  exit 1
fi

printf \
  '{"status":"passed","attempts":%s,"allowed":%s,"rejected":%s,"stored":%s,"rows":%s}\n' \
  "$attempts" "$allowed" "$rejected" "$stored" "$rows"
