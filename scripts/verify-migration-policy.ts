import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

type Manifest = {
  schemaVersion: number
  baseline: { file: string; sha256: string; mode: string; immutableAfter: string }
}

const directory = join(process.cwd(), 'supabase', 'migrations')
const manifest = JSON.parse(
  readFileSync(join(directory, 'manifest.json'), 'utf8'),
) as Manifest
const files = readdirSync(directory)
  .filter((file) => file.endsWith('.sql'))
  .sort()
const failures: string[] = []
const destructive = [
  /\bdrop\s+(table|type|schema|extension)\b/i,
  /\balter\s+table\b[\s\S]{0,200}\bdrop\s+column\b/i,
  /\balter\s+table\b[\s\S]{0,200}\brename\s+(column|to)\b/i,
  /\balter\s+table\b[\s\S]{0,200}\balter\s+column\b[\s\S]{0,100}\btype\b/i,
  /\balter\s+table\b[\s\S]{0,200}\bset\s+not\s+null\b/i,
  /\btruncate\b/i,
]

if (manifest.schemaVersion !== 1) failures.push('manifest.schemaVersion debe ser 1')
if (files.length === 0) failures.push('No existen migraciones')
if (files[0] !== manifest.baseline.file) {
  failures.push(`La primera migración debe ser ${manifest.baseline.file}`)
}

for (const file of files) {
  if (!/^\d{12,14}_[a-z0-9_]+\.sql$/.test(file)) {
    failures.push(`${file}: nombre inválido`)
  }
  const sql = readFileSync(join(directory, file), 'utf8')
  const mode = sql.match(/^-- migration-mode: (baseline|expand|contract)$/m)?.[1]
  if (!mode) {
    failures.push(`${file}: falta migration-mode`)
    continue
  }
  if (file === manifest.baseline.file) {
    const digest = createHash('sha256').update(sql).digest('hex')
    if (mode !== 'baseline') failures.push(`${file}: debe ser baseline`)
    if (digest !== manifest.baseline.sha256) failures.push(`${file}: baseline modificado`)
  } else if (mode === 'baseline') {
    failures.push(`${file}: solo la primera migración puede ser baseline`)
  }
  if (mode === 'expand') {
    for (const pattern of destructive) {
      if (pattern.test(sql)) failures.push(`${file}: DDL destructivo prohibido en expand (${pattern})`)
    }
  }
  if (mode === 'contract') {
    const required = [
      /^-- contract-approved: true$/m,
      /^-- minimum-compatible-release: \d{4}-\d{2}-\d{2}$/m,
      /^-- backup-evidence: (https:\/\/|ci:\/\/)\S+$/m,
      /^-- rollback-plan: \S.+$/m,
    ]
    for (const header of required) {
      if (!header.test(sql)) failures.push(`${file}: metadato contract faltante (${header})`)
    }
  }
}

const report = {
  status: failures.length === 0 ? 'passed' : 'failed',
  baseline: basename(manifest.baseline.file),
  migrations: files.length,
  failures,
}
console.log(JSON.stringify(report, null, 2))
if (failures.length > 0) process.exit(1)
