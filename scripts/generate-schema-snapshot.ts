// Genera dist/schema-snapshot.sql: las migraciones canónicas concatenadas en
// un solo archivo legible para revisiones. La fuente de verdad del esquema
// sigue siendo supabase/migrations/; este artefacto se regenera, no se edita.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Manifest = {
  schemaVersion: number
  baseline: { file: string; sha256: string; mode: string; immutableAfter: string }
}

const migrationsDir = join(process.cwd(), 'supabase', 'migrations')
const manifest = JSON.parse(
  readFileSync(join(migrationsDir, 'manifest.json'), 'utf8'),
) as Manifest
const files = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort()
const failures: string[] = []

if (files.length === 0) failures.push('No existen migraciones en supabase/migrations/')
if (files[0] !== manifest.baseline.file) {
  failures.push(
    `La primera migración (${files[0]}) no coincide con la baseline del manifest (${manifest.baseline.file})`,
  )
}
if (failures.length) {
  console.error(JSON.stringify({ status: 'failed', failures }, null, 2))
  process.exit(1)
}

const header = [
  '-- GENERADO — no editar.',
  '-- Snapshot legible del esquema canónico de CobraClaro.',
  '-- Fuente de verdad: supabase/migrations/ aplicada en orden lexicográfico.',
  '-- Regenerar con: npx tsx scripts/generate-schema-snapshot.ts',
  `-- Migraciones incluidas: ${files.length}. Baseline: ${manifest.baseline.file}.`,
  '',
].join('\n')

const body = files
  .map((file) =>
    [
      `-- ===== Inicio de migración: ${file} =====`,
      readFileSync(join(migrationsDir, file), 'utf8').trimEnd(),
      `-- ===== Fin de migración: ${file} =====`,
    ].join('\n'),
  )
  .join('\n\n')

const outputPath = join(process.cwd(), 'dist', 'schema-snapshot.sql')
mkdirSync(join(process.cwd(), 'dist'), { recursive: true })
writeFileSync(outputPath, `${header}${body}\n`)

console.log(
  JSON.stringify(
    { status: 'generated', output: 'dist/schema-snapshot.sql', migrations: files.length },
    null,
    2,
  ),
)
