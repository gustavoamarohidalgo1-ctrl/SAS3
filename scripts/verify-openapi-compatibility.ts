/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import {
  READ_API_LIFECYCLE,
} from '../shared/read-api-contract'
import { COMMAND_API_LIFECYCLE } from '../shared/command-api-contract'
import { apiLifecycleHeaders } from '../shared/api-lifecycle'

type Doc = Record<string, any>
const commandApi = process.argv[2] === 'command'
const baselinePath = commandApi
  ? 'docs/openapi/baselines/command-api-v1.2026-07-27.yaml'
  : 'docs/openapi/baselines/read-api-v1.2026-07-27.yaml'
const currentPath = commandApi
  ? 'docs/openapi/command-api-v1.yaml'
  : 'docs/openapi/read-api-v1.yaml'
const expectedLifecycle = commandApi
  ? COMMAND_API_LIFECYCLE
  : READ_API_LIFECYCLE
const baseline = parse(readFileSync(baselinePath, 'utf8')) as Doc
const current = parse(readFileSync(currentPath, 'utf8')) as Doc
const failures: string[] = []

try {
  apiLifecycleHeaders(current['x-cobraclaro-lifecycle'])
} catch (error) {
  failures.push(
    `Ciclo de vida inválido: ${
      error instanceof Error ? error.message : String(error)
    }`,
  )
}
for (const [key, expected] of Object.entries(expectedLifecycle)) {
  if (current['x-cobraclaro-lifecycle']?.[key] !== expected) {
    failures.push(`Ciclo de vida ${key} difiere del runtime`)
  }
}
const baselineLifecycle = baseline['x-cobraclaro-lifecycle']
if (baselineLifecycle) {
  if (baselineLifecycle.introducedAt !== current['x-cobraclaro-lifecycle']?.introducedAt) {
    failures.push('La fecha de introducción de la API cambió')
  }
  if (
    baselineLifecycle.status === 'deprecated'
    && current['x-cobraclaro-lifecycle']?.status !== 'deprecated'
  ) {
    failures.push('Una API deprecada volvió a estado activo')
  }
}

function resolve(doc: Doc, value: any): any {
  if (!value?.$ref) return value
  return value.$ref
    .replace(/^#\//, '')
    .split('/')
    .reduce((node: any, part: string) => node?.[part.replace(/~1/g, '/').replace(/~0/g, '~')], doc)
}

function compareSchema(oldDoc: Doc, oldValue: any, newDoc: Doc, newValue: any, at: string): void {
  const oldSchema = resolve(oldDoc, oldValue)
  const newSchema = resolve(newDoc, newValue)
  if (!newSchema) return failures.push(`${at}: esquema eliminado`)
  if (oldSchema.type && JSON.stringify(newSchema.type) !== JSON.stringify(oldSchema.type)) {
    failures.push(`${at}: tipo cambió`)
  }
  const oldRequired = oldSchema.required ?? []
  const newRequired = newSchema.required ?? []
  for (const name of oldRequired) {
    if (!newRequired.includes(name)) failures.push(`${at}.${name}: dejó de ser obligatorio`)
  }
  for (const [name, child] of Object.entries(oldSchema.properties ?? {})) {
    if (!(name in (newSchema.properties ?? {}))) failures.push(`${at}.${name}: propiedad eliminada`)
    else compareSchema(oldDoc, child, newDoc, newSchema.properties[name], `${at}.${name}`)
  }
  if (oldSchema.items) compareSchema(oldDoc, oldSchema.items, newDoc, newSchema.items, `${at}[]`)
  if (oldSchema.enum && JSON.stringify(oldSchema.enum) !== JSON.stringify(newSchema.enum)) {
    failures.push(`${at}: enum de respuesta cambió`)
  }
  for (let index = 0; index < (oldSchema.allOf?.length ?? 0); index += 1) {
    compareSchema(oldDoc, oldSchema.allOf[index], newDoc, newSchema.allOf?.[index], `${at}.allOf[${index}]`)
  }
}

function parameterMap(doc: Doc, operation: Doc): Map<string, any> {
  return new Map((operation.parameters ?? []).map((item: any) => {
    const parameter = resolve(doc, item)
    return [`${parameter.in}:${parameter.name}`, parameter]
  }))
}

const oldMajor = String(baseline.info?.version).split('.')[0]
const newMajor = String(current.info?.version).split('.')[0]
if (oldMajor !== newMajor) failures.push('La versión mayor de la API cambió')
for (const [path, oldPath] of Object.entries(baseline.paths ?? {})) {
  const newPath = current.paths?.[path]
  if (!newPath) {
    failures.push(`${path}: ruta eliminada`)
    continue
  }
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const oldOperation = (oldPath as Doc)[method]
    if (!oldOperation) continue
    const newOperation = newPath[method]
    const at = `${method.toUpperCase()} ${path}`
    if (!newOperation) {
      failures.push(`${at}: operación eliminada`)
      continue
    }
    const oldSecurity = JSON.stringify(oldOperation.security ?? baseline.security ?? [])
    const newSecurity = JSON.stringify(newOperation.security ?? current.security ?? [])
    if (oldSecurity !== newSecurity) failures.push(`${at}: seguridad cambió`)
    const oldParameters = parameterMap(baseline, oldOperation)
    const newParameters = parameterMap(current, newOperation)
    for (const [key, oldParameter] of oldParameters) {
      const next = newParameters.get(key)
      if (!next) {
        failures.push(`${at}: parámetro ${key} eliminado`)
        continue
      }
      if (!oldParameter.required && next.required) failures.push(`${at}: ${key} ahora es obligatorio`)
      const oldSchema = resolve(baseline, oldParameter.schema)
      const newSchema = resolve(current, next.schema)
      if (JSON.stringify(oldSchema.type) !== JSON.stringify(newSchema.type)) {
        failures.push(`${at}: tipo de ${key} cambió`)
      }
      if (oldSchema.enum?.some((value: any) => !newSchema.enum?.includes(value))) {
        failures.push(`${at}: se eliminó un valor de ${key}`)
      }
      if (newSchema.maximum < oldSchema.maximum || newSchema.maxLength < oldSchema.maxLength) {
        failures.push(`${at}: límite máximo de ${key} se redujo`)
      }
      if (newSchema.minimum > oldSchema.minimum) failures.push(`${at}: mínimo de ${key} aumentó`)
    }
    for (const [code, oldResponseValue] of Object.entries(oldOperation.responses ?? {})) {
      const newResponseValue = newOperation.responses?.[code]
      if (!newResponseValue) {
        failures.push(`${at}: respuesta ${code} eliminada`)
        continue
      }
      const oldResponse = resolve(baseline, oldResponseValue)
      const newResponse = resolve(current, newResponseValue)
      for (const [mediaType, oldMedia] of Object.entries(oldResponse.content ?? {})) {
        const newMedia = newResponse.content?.[mediaType]
        if (!newMedia) failures.push(`${at} ${code}: contenido ${mediaType} eliminado`)
        else compareSchema(baseline, (oldMedia as Doc).schema, current, newMedia.schema, `${at} ${code}`)
      }
    }
  }
}

console.log(JSON.stringify({
  status: failures.length ? 'failed' : 'passed',
  baseline: baselinePath,
  current: currentPath,
  failures,
}, null, 2))
if (failures.length) process.exit(1)
