import { readFileSync, readdirSync } from 'node:fs'

type EventDefinition = {
  aggregate: string
  requiredPayload: string[]
  optionalPayload: string[]
}
type Registry = { contractVersion: string; events: Record<string, EventDefinition> }

const currentPath = 'contracts/domain-events.json'
const baselinePath = 'contracts/baselines/domain-events.2026-07-27.json'
const current = JSON.parse(readFileSync(currentPath, 'utf8')) as Registry
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as Registry
// La fuente canónica del esquema es supabase/migrations/; cada evento del
// contrato debe emitirse desde alguna migración.
const sql = readdirSync('supabase/migrations')
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => readFileSync(`supabase/migrations/${file}`, 'utf8'))
  .join('\n')
const failures: string[] = []

for (const [name, oldDefinition] of Object.entries(baseline.events)) {
  const next = current.events[name]
  if (!next) {
    failures.push(`${name}: evento eliminado; publique una versión nueva`)
    continue
  }
  if (next.aggregate !== oldDefinition.aggregate) failures.push(`${name}: aggregate cambió`)
  if (JSON.stringify(next.requiredPayload) !== JSON.stringify(oldDefinition.requiredPayload)) {
    failures.push(`${name}: payload obligatorio cambió`)
  }
  for (const field of oldDefinition.optionalPayload) {
    if (![...next.requiredPayload, ...next.optionalPayload].includes(field)) {
      failures.push(`${name}: campo opcional ${field} eliminado`)
    }
  }
}
for (const [name, definition] of Object.entries(current.events)) {
  const match = name.match(/^(.+)\.v([1-9]\d*)$/)
  if (!match) {
    failures.push(`${name}: nombre sin versión .vN`)
    continue
  }
  if (new Set([...definition.requiredPayload, ...definition.optionalPayload]).size !==
      definition.requiredPayload.length + definition.optionalPayload.length) {
    failures.push(`${name}: campo de payload duplicado`)
  }
  const [eventType, version] = match.slice(1)
  const occurrence = new RegExp(
    `'${eventType.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}'\\s*,\\s*${version}\\s*,`,
    'm',
  )
  if (!occurrence.test(sql)) failures.push(`${name}: no se emite desde el esquema`)
}

console.log(JSON.stringify({
  status: failures.length ? 'failed' : 'passed',
  baseline: baselinePath,
  events: Object.keys(current.events).length,
  failures,
}, null, 2))
if (failures.length) process.exit(1)
