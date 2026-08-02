#!/usr/bin/env bash
# Equivalencia del esquema: aplica supabase/schema.sql (cargador \ir de las
# migraciones) en una base desechable y scripts/apply-database-migrations.sh
# (glob ordenado de supabase/migrations/) en otra, y compara catálogo y
# semillas. Como el cargador ya no contiene DDL propio, esta prueba garantiza
# que ambas rutas de aplicación recorren exactamente las mismas migraciones
# en el mismo orden.
set -euo pipefail

: "${CANONICAL_DATABASE_URL:?CANONICAL_DATABASE_URL es obligatorio}"
: "${MIGRATION_DATABASE_URL:?MIGRATION_DATABASE_URL es obligatorio}"

canonical_name="$(psql "$CANONICAL_DATABASE_URL" -XAtqc 'select current_database()')"
migration_name="$(psql "$MIGRATION_DATABASE_URL" -XAtqc 'select current_database()')"
if [[ "$canonical_name" != cobraclaro_canonical_* || "$migration_name" != cobraclaro_migration_* ]]; then
  echo "Use bases desechables con prefijos cobraclaro_canonical_ y cobraclaro_migration_." >&2
  exit 1
fi
if [[ "$CANONICAL_DATABASE_URL" == "$MIGRATION_DATABASE_URL" ]]; then
  echo "Las URLs deben apuntar a bases distintas." >&2
  exit 1
fi
for url in "$CANONICAL_DATABASE_URL" "$MIGRATION_DATABASE_URL"; do
  tables="$(psql "$url" -XAtqc "select count(*) from pg_tables where schemaname in ('public','private')")"
  [[ "$tables" == "0" ]] || { echo "La base $url no está vacía." >&2; exit 1; }
done

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
psql "$CANONICAL_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/schema.sql >/dev/null
DATABASE_URL="$MIGRATION_DATABASE_URL" bash scripts/apply-database-migrations.sh >/dev/null
# private.schema_migrations es el registro del aplicador idempotente: solo lo
# crea la ruta por migraciones (apply-database-migrations.sh), no el cargador
# canónico, así que se excluye explícitamente de la comparación de esquemas.
pg_dump "$CANONICAL_DATABASE_URL" --schema-only --no-owner --no-privileges \
  --exclude-table=private.schema_migrations \
  >"$tmp_dir/canonical.sql"
pg_dump "$MIGRATION_DATABASE_URL" --schema-only --no-owner --no-privileges \
  --exclude-table=private.schema_migrations \
  >"$tmp_dir/migration.sql"
sed -E '/^-- Dumped (from|by)/d; /^\\restrict /d; /^\\unrestrict /d' \
  "$tmp_dir/canonical.sql" >"$tmp_dir/canonical.normalized.sql"
sed -E '/^-- Dumped (from|by)/d; /^\\restrict /d; /^\\unrestrict /d' \
  "$tmp_dir/migration.sql" >"$tmp_dir/migration.normalized.sql"
diff -u "$tmp_dir/canonical.normalized.sql" "$tmp_dir/migration.normalized.sql"

snapshot_sql="select jsonb_build_object(
  'countryPacks',(select jsonb_agg(to_jsonb(t) order by country_code) from
    (select country_code,name,default_currency,default_locale,default_timezone,
      tax_id_label,tax_provider,data_region,enabled,config from public.country_packs) t),
  'featureFlags',(select jsonb_agg(to_jsonb(t) order by key) from
    (select organization_id,key,enabled,config,starts_at,ends_at from public.feature_flags) t),
  'goals',(select jsonb_agg(to_jsonb(t) order by key) from
    (select key,label,target_value,target_year,unit,definition from public.strategic_goals) t),
  'consumers',(select jsonb_agg(to_jsonb(t) order by name) from
    (select name,event_types,enabled,max_attempts from public.outbox_consumers) t)
)::text"
psql "$CANONICAL_DATABASE_URL" -XAtqc "$snapshot_sql" >"$tmp_dir/canonical.json"
psql "$MIGRATION_DATABASE_URL" -XAtqc "$snapshot_sql" >"$tmp_dir/migration.json"
diff -u "$tmp_dir/canonical.json" "$tmp_dir/migration.json"
printf '{"status":"passed","schemaEquivalent":true,"seedEquivalent":true}\n'
