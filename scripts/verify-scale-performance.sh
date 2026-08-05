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
    echo "Refusing scale fixture: database must start with cobraclaro_scale_." >&2
    exit 1
    ;;
esac

scale_organizations="${SCALE_ORGANIZATIONS:-20}"
clients_per_organization="${CLIENTS_PER_ORGANIZATION:-25}"
invoices_per_organization="${INVOICES_PER_ORGANIZATION:-500}"
benchmark_iterations="${BENCHMARK_ITERATIONS:-50}"
p95_threshold_ms="${P95_THRESHOLD_MS:-300}"

require_positive_integer() {
  local name="$1"
  local value="$2"
  local maximum="$3"
  if ! [[ "$value" =~ ^[1-9][0-9]*$ ]] || [ "$value" -gt "$maximum" ]; then
    printf '%s debe ser un entero entre 1 y %s.\n' "$name" "$maximum" >&2
    exit 2
  fi
}

require_positive_integer SCALE_ORGANIZATIONS "$scale_organizations" 10000
require_positive_integer \
  CLIENTS_PER_ORGANIZATION "$clients_per_organization" 100000
require_positive_integer \
  INVOICES_PER_ORGANIZATION "$invoices_per_organization" 10000000
require_positive_integer BENCHMARK_ITERATIONS "$benchmark_iterations" 1000
if ! [[ "$p95_threshold_ms" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
  printf 'P95_THRESHOLD_MS debe ser un número no negativo.\n' >&2
  exit 2
fi

psql "$DATABASE_URL" \
  -v scale_organizations="$scale_organizations" \
  -v clients_per_organization="$clients_per_organization" \
  -v invoices_per_organization="$invoices_per_organization" \
  -f supabase/tests/scale_fixture.sql

if [ "${ENFORCE_TARGET_SCALE:-false}" = "true" ]; then
  psql "$DATABASE_URL" \
    -v ON_ERROR_STOP=1 \
    -v scale_organizations="$scale_organizations" \
    -v clients_per_organization="$clients_per_organization" \
    -v invoices_per_organization="$invoices_per_organization" \
    -f scripts/sql/configure-target-scale.sql \
    -f supabase/tests/target_scale_assertions.sql
fi

psql "$DATABASE_URL" \
  -v benchmark_iterations="$benchmark_iterations" \
  -v p95_threshold_ms="$p95_threshold_ms" \
  -f supabase/tests/performance_benchmark.sql \
  -f supabase/tests/financial_query_plan_gate.sql
