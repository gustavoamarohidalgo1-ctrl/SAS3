#!/usr/bin/env bash
# Aplicador idempotente de migraciones CobraClaro.
#
# Mantiene un registro en private.schema_migrations (filename, applied_at,
# checksum SHA-256) y lo usa para decidir qué aplicar:
#   - base vacía: crea el registro y aplica todas las migraciones en orden;
#   - con registro: salta las ya aplicadas y aplica solo las pendientes;
#   - migración registrada cuyo checksum cambió: error (deriva grave);
#   - base con tablas pero sin registro: error (base a medio migrar).
# Cada migración se aplica junto con su registro en una sola transacción, de
# modo que nunca queda aplicada sin registrar ni registrada sin aplicar.
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL es obligatorio." >&2
  exit 1
fi

query() {
  psql "$DATABASE_URL" -XAtqc "$1"
}

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

has_registry="$(query "select count(*) from pg_tables where schemaname = 'private' and tablename = 'schema_migrations'")"
user_tables="$(query "select count(*) from pg_tables where schemaname in ('public','private')")"

if [[ "$has_registry" == "0" && "$user_tables" != "0" ]]; then
  echo "La base contiene $user_tables tablas pero no tiene registro private.schema_migrations:" >&2
  echo "está a medio migrar y no es seguro continuar." >&2
  echo "Acciones posibles:" >&2
  echo "  1. Restaura una base vacía y vuelve a ejecutar este script; o" >&2
  echo "  2. Crea private.schema_migrations y registra a mano las migraciones ya" >&2
  echo "     aplicadas con su checksum SHA-256, y reintenta." >&2
  exit 1
fi

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "
create schema if not exists private;
create table if not exists private.schema_migrations (
  filename text primary key,
  applied_at timestamptz not null default now(),
  checksum text not null
);"

for migration in supabase/migrations/[0-9]*.sql; do
  filename="$(basename "$migration")"
  checksum="$(sha256 "$migration")"
  recorded="$(query "select checksum from private.schema_migrations where filename = '$filename'")"
  if [[ -n "$recorded" ]]; then
    if [[ "$recorded" != "$checksum" ]]; then
      echo "Deriva detectada en $filename: fue aplicada con checksum $recorded" >&2
      echo "pero el archivo actual tiene checksum $checksum." >&2
      echo "Las migraciones aplicadas son inmutables; restaura el archivo original" >&2
      echo "o reconcilia la base manualmente antes de reintentar." >&2
      exit 1
    fi
    echo "Saltando $filename (ya aplicada)"
    continue
  fi
  echo "Aplicando $filename"
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction \
    -f "$migration" \
    -c "insert into private.schema_migrations (filename, checksum) values ('$filename', '$checksum');"
done
