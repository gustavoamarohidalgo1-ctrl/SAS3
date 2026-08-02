#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL es obligatorio}"

row="$(
  psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 -AtF $'\t' -c "
    set role service_role;
    with assessment as (
      select public.evaluate_production_reliability(
        clock_timestamp()
      ) as value
    )
    select value ->> 'status', value::text
    from assessment;
  "
)"
status="${row%%$'\t'*}"
payload="${row#*$'\t'}"
printf '%s\n' "$payload"

case "$status" in
  healthy) exit 0 ;;
  breached) exit 1 ;;
  insufficient_evidence) exit 2 ;;
  *)
    printf 'Estado de preparación desconocido: %s\n' "$status" >&2
    exit 3
    ;;
esac
