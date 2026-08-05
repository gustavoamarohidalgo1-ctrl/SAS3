#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL es obligatorio}"

database_name="$(psql "$DATABASE_URL" -XAtqc 'select current_database()')"
if [[ "$database_name" != cobraclaro_bulk_* ]]; then
  echo "Use una base desechable con prefijo cobraclaro_bulk_." >&2
  exit 1
fi

organization_id="52000000-0000-0000-0000-000000000010"
actor_id="52000000-0000-0000-0000-000000000001"
client_id="52000000-0000-0000-0000-000000000100"
invoice_id="52000000-0000-0000-0000-000000001000"
result_directory="$(mktemp -d /tmp/cobraclaro-bulk-results.XXXXXX)"

cleanup() {
  case "$result_directory" in
    /tmp/cobraclaro-bulk-results.*) rm -rf "$result_directory" ;;
  esac
}
trap cleanup EXIT

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -q <<SQL
insert into auth.users (id) values ('$actor_id');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values ('$organization_id', 'Lotes concurrentes', 'PE',
  '20520000001', 'PEN', 'America/Lima');
insert into public.profiles (id, organization_id, full_name, role)
values ('$actor_id', '$organization_id', 'Owner Concurrente', 'owner');
insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values ('$client_id', '$organization_id', 'Cliente Concurrente',
  '20520000100', 10000, 'PEN');
insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values ('$invoice_id', '$organization_id', '$client_id', 'BULK-CONCURRENT',
  current_date, current_date + 30, 'PEN', 100, 100);
SQL

pids=()
for attempt in 1 2; do
  (
    output_file="$result_directory/$attempt.output"
    if psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 \
      -c "select set_config('request.jwt.claim.sub', '$actor_id', false);" \
      -c "select set_config('request.jwt.claim.aal', 'aal2', false);" \
      -c "set role authenticated;" \
      -c "select public.register_bulk_payment(
        jsonb_build_array(jsonb_build_object(
          'invoiceId', '$invoice_id', 'amount', 100, 'currency', 'PEN')),
        'transfer', 'CONCURRENT', 'bulk-concurrent-command-00$attempt');" \
      >"$output_file" 2>&1; then
      echo allowed >"$result_directory/$attempt.state"
    elif grep -q 'El pago supera el saldo pendiente' "$output_file"; then
      echo rejected >"$result_directory/$attempt.state"
    else
      echo invalid >"$result_directory/$attempt.state"
    fi
  ) &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done

read -r allowed rejected invalid < <(awk '
  $0 == "allowed" { allowed += 1 }
  $0 == "rejected" { rejected += 1 }
  $0 == "invalid" { invalid += 1 }
  END { print allowed + 0, rejected + 0, invalid + 0 }
' "$result_directory"/*.state)
payments="$(psql "$DATABASE_URL" -XAtqc \
  "select count(*) from public.payments where invoice_id = '$invoice_id'")"
balance="$(psql "$DATABASE_URL" -XAtqc \
  "select outstanding_amount from public.invoices where id = '$invoice_id'")"

if [[ "$allowed" != 1 || "$rejected" != 1 || "$invalid" != 0 ||
      "$payments" != 1 || "$balance" != 0.0000 ]]; then
  printf 'Concurrencia inválida: allowed=%s rejected=%s invalid=%s payments=%s balance=%s\n' \
    "$allowed" "$rejected" "$invalid" "$payments" "$balance" >&2
  exit 1
fi
printf '{"status":"passed","allowed":%s,"rejected":%s,"payments":%s,"balance":%s}\n' \
  "$allowed" "$rejected" "$payments" "$balance"
