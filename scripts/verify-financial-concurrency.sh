#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
database_name="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc 'select current_database()')"
if [[ "$database_name" != cobraclaro_financial_* ]]; then
  echo "Refusing concurrency fixture: database must start with cobraclaro_financial_." >&2
  exit 1
fi
organization_id="55000000-0000-0000-0000-000000000010"
profile_id="55000000-0000-0000-0000-000000000001"
period_id="55000000-0000-0000-0000-000000000100"
payment_id="55000000-0000-0000-0000-000000000400"
left_result="$(mktemp /tmp/cobraclaro-financial-left.XXXXXX)"
right_result="$(mktemp /tmp/cobraclaro-financial-right.XXXXXX)"
refund_left="$(mktemp /tmp/cobraclaro-refund-left.XXXXXX)"
refund_right="$(mktemp /tmp/cobraclaro-refund-right.XXXXXX)"
trap 'rm -f "$left_result" "$right_result" "$refund_left" "$refund_right"' EXIT

fixture_count="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
  "select count(*) from public.organizations where id='$organization_id'")"
if [[ "$fixture_count" != "0" ]]; then
  echo "Financial concurrency database must be clean." >&2
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v organization_id="$organization_id" \
  -v profile_id="$profile_id" -v period_id="$period_id" <<'SQL'
insert into auth.users (id) values (:'profile_id');
insert into public.organizations (id,name,country_code,tax_id,currency,timezone)
values (:'organization_id','Financial concurrency fixture','PE','20550000001','PEN','America/Lima');
insert into public.profiles (id,organization_id,full_name,role)
values (:'profile_id',:'organization_id','Concurrency worker','admin');
insert into public.accounting_periods (id,organization_id,starts_on,ends_on,status,ledger_root_hash,
  closed_by,closed_at) values (:'period_id',:'organization_id','2026-07-01','2026-07-31','closed',
  repeat('a',64),:'profile_id',clock_timestamp());
insert into public.clients (id,organization_id,legal_name,tax_id,credit_limit,credit_currency)
values ('55000000-0000-0000-0000-000000000200',:'organization_id','Concurrency client',
  '20550000002',1000,'PEN');
insert into public.invoices (id,organization_id,client_id,number,issued_at,due_at,currency,
  original_amount,outstanding_amount) values ('55000000-0000-0000-0000-000000000300',
  :'organization_id','55000000-0000-0000-0000-000000000200','CONCURRENT-1',current_date,
  current_date+30,'PEN',100,100);
insert into public.payments (id,organization_id,invoice_id,idempotency_key,currency,amount,
  paid_at,method,reference,created_by) values ('55000000-0000-0000-0000-000000000400',
  :'organization_id','55000000-0000-0000-0000-000000000300','concurrent-payment',
  'PEN',100,clock_timestamp(),'transfer','CONCURRENT',:'profile_id');
insert into public.financial_export_jobs (organization_id,erp_key,period_id,requested_by)
values (:'organization_id','download',:'period_id',:'profile_id'),
  (:'organization_id','download',:'period_id',:'profile_id');
SQL

claim_job() {
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
    "select set_config('request.jwt.claim.role','service_role',false); select public.claim_financial_export_jobs(1)->0->>'id';" | tail -1
}

claim_job >"$left_result" & left_pid=$!
claim_job >"$right_result" & right_pid=$!
wait "$left_pid"; wait "$right_pid"

left_id="$(tr -d '[:space:]' <"$left_result")"
right_id="$(tr -d '[:space:]' <"$right_result")"
if [[ -z "$left_id" || -z "$right_id" || "$left_id" = "$right_id" ]]; then
  echo "Concurrent financial claims were not isolated." >&2
  exit 1
fi

request_refund() {
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.role','authenticated',false); select set_config('request.jwt.claim.sub','$profile_id',false); select public.request_payment_refund('$payment_id',60,'Concurrent refund with validated contractual evidence');"
}
set +e
request_refund >"$refund_left" 2>&1 & refund_left_pid=$!
request_refund >"$refund_right" 2>&1 & refund_right_pid=$!
wait "$refund_left_pid"; refund_left_status=$?
wait "$refund_right_pid"; refund_right_status=$?
set -e
if [[ "$refund_left_status" -eq "$refund_right_status" ]]; then
  echo "Concurrent refunds did not produce exactly one accepted request." >&2
  exit 1
fi
refund_total="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "select coalesce(sum(amount),0) from public.payment_refunds where payment_id='$payment_id'")"
if [[ "$refund_total" != "60.0000" ]]; then
  echo "Concurrent refund cap failed: total=$refund_total." >&2
  exit 1
fi

printf '{"status":"passed","distinctClaims":2,"acceptedConcurrentRefunds":1}\n'
