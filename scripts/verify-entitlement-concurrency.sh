#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL es obligatorio}"

database_name="$(psql "$DATABASE_URL" -XAtqc 'select current_database()')"
if [[ "$database_name" != cobraclaro_entitlements_* ]]; then
  echo "Use una base desechable con prefijo cobraclaro_entitlements_." >&2
  exit 1
fi

organization_id="35000000-0000-0000-0000-000000000010"
actor_id="35000000-0000-0000-0000-000000000001"
client_id="35000000-0000-0000-0000-000000000100"
attempts=20
expected_allowed=5
result_directory="$(mktemp -d /tmp/cobraclaro-entitlements-results.XXXXXX)"

cleanup() {
  case "$result_directory" in
    /tmp/cobraclaro-entitlements-results.*)
      rm -rf "$result_directory"
      ;;
  esac
}
trap cleanup EXIT

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -q <<SQL
update public.subscription_plan_entitlements
set entitlement_value = '$expected_allowed'
where plan = 'starter' and entitlement_key = 'invoices_per_month';
insert into auth.users (id) values ('$actor_id');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('$organization_id', 'Concurrencia de capacidades', 'PE',
   '20350000001', 'PEN', 'America/Lima');
insert into public.profiles (id, organization_id, full_name, role)
values ('$actor_id', '$organization_id', 'Dueño Concurrente', 'owner');
insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('$client_id', '$organization_id', 'Cliente Concurrente',
   '20350000100', 10000, 'PEN');
select public.apply_subscription_provider_event(
  'billing-test', 'concurrency-event-001', '$organization_id',
  'starter', 'active', 'customer-concurrency', 'subscription-concurrency',
  null, clock_timestamp() + interval '1 month', false
);
SQL

pids=()
for attempt in $(seq 1 "$attempts"); do
  (
    output_file="$result_directory/$attempt.output"
    if psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 \
      -c "select set_config('request.jwt.claim.sub', '$actor_id', false);" \
      -c "select set_config('request.jwt.claim.aal', 'aal2', false);" \
      -c "set role authenticated;" \
      -c "select public.create_invoice(
        '$client_id', 'CONCURRENT-$attempt', current_date, current_date + 30,
        'PEN', 10, 'concurrent-invoice-$(printf '%04d' "$attempt")'
      );" >"$output_file" 2>&1; then
      echo allowed >"$result_directory/$attempt.state"
    elif grep -q 'límite mensual de facturas' "$output_file"; then
      echo rejected >"$result_directory/$attempt.state"
    else
      echo invalid >"$result_directory/$attempt.state"
    fi
  ) &
  pids+=("$!")
done

for pid in "${pids[@]}"; do wait "$pid"; done

read -r allowed rejected invalid < <(
  awk '
    $0 == "allowed" { allowed += 1 }
    $0 == "rejected" { rejected += 1 }
    $0 == "invalid" { invalid += 1 }
    END { print allowed + 0, rejected + 0, invalid + 0 }
  ' "$result_directory"/*.state
)
stored="$(psql "$DATABASE_URL" -XAtqc \
  "select count(*) from public.invoices where organization_id = '$organization_id'")"
events="$(psql "$DATABASE_URL" -XAtqc \
  "select count(*) from public.outbox_events
   where organization_id = '$organization_id' and event_type = 'invoice.created'")"

if [[ "$allowed" != "$expected_allowed" ||
      "$rejected" != "$((attempts - expected_allowed))" ||
      "$invalid" != "0" ||
      "$stored" != "$expected_allowed" ||
      "$events" != "$expected_allowed" ]]; then
  printf \
    'Capacidad concurrente inválida: allowed=%s rejected=%s invalid=%s stored=%s events=%s\n' \
    "$allowed" "$rejected" "$invalid" "$stored" "$events" >&2
  exit 1
fi

printf \
  '{"status":"passed","attempts":%s,"allowed":%s,"rejected":%s,"stored":%s,"events":%s}\n' \
  "$attempts" "$allowed" "$rejected" "$stored" "$events"
