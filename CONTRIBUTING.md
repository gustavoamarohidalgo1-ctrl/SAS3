# Contribuir a CobraClaro

CobraClaro protege dinero, aislamiento multi-tenant y contratos con
integradores mediante puertas mecánicas de CI. Esta guía convierte esas
reglas en checklists accionables por tipo de cambio; cada paso cita el
comando que lo verifica, para que ninguna regla dependa de la memoria de
quien la escribió.

La clasificación blocking/informational de cada puerta está en
[`docs/PILOT_GATES.md`](docs/PILOT_GATES.md): las blocking jamás se relajan
y las informational reportan sin impedir el merge durante el piloto.

## Arranque

Requisitos: Node.js 22 (el mismo que usa CI) y npm.

```bash
npm ci
npm run dev
```

La aplicación queda disponible normalmente en `http://localhost:5173`. En
desarrollo, `VITE_APP_MODE=demo` usa datos demostrativos aislados en
`localStorage`; muestra una advertencia permanente y nunca debe usarse con
información real. Para acotar capacidades, `VITE_PILOT_CAPABILITIES` acepta
una lista separada por comas (por ejemplo
`dashboard,portfolio,clients,operations,analytics`).

El ciclo rápido antes de abrir un pull request:

```bash
npm run lint
npm test            # vitest, incluye los tests de paridad de shared/
npm run test:coverage
```

### Las tres puertas

- `npm run verify:source` — controles de código, sin infraestructura: lint,
  cobertura, contratos de API y eventos, política de migraciones, tablas y
  derivación de tenant, fronteras de módulos, autenticación de edge
  functions y seguridad del navegador. Corre en cada pull request y push;
  ejecútala antes de pedir revisión.
- `npm run verify:artifact` — controles del paquete generado: build
  completo, portal de desarrolladores, SDK, chunks de features, SBOM,
  política de dependencias, artefacto de release, topología y contratos de
  infraestructura, credenciales y DR. Corre en cada pull request y push;
  requiere haber compilado (`npm run build` va incluido).
- `npm run verify:connected` — evidencia que requiere una base PostgreSQL
  desechable con `DATABASE_URL`: primero política y equivalencia de
  migraciones (`test:migrations`), después `verify:connected:core`
  (blocking: RLS, dinero, idempotencia) y `verify:connected:extended`
  (informational durante el piloto). En CI la corre el job `database` sobre
  una instancia efímera; en local, apunta `DATABASE_URL` a una base
  desechable, nunca a producción.

El detalle puerta por puerta está en [`docs/VERIFYING.md`](docs/VERIFYING.md).

## Checklist: nueva migración SQL

Las migraciones viven en `supabase/migrations/` y siguen la estrategia
expand/contract del ADR 0003. Lo verifican `npm run test:migration-policy`
y `npm run test:migration-upgrade` (agrupados en `npm run test:migrations`).

- [ ] Nombra el archivo `YYYYMMDDHHMM_nombre_en_snake_case.sql` (el patrón
      exigido es `^\d{12,14}_[a-z0-9_]+\.sql$`). Nunca edites una migración
      ya aplicada.
- [ ] Declara el modo en la primera línea: `-- migration-mode: expand`. En
      modo expand está prohibido el DDL destructivo (`drop table|type|
      schema|extension`, `drop column`, `rename`, `alter column ... type`,
      `set not null`, `truncate`); esos cambios van en una fase `contract`
      posterior, que exige además las cabeceras `-- contract-approved:
      true`, `-- minimum-compatible-release: YYYY-MM-DD`, `--
      backup-evidence: https://…|ci://…` y `-- rollback-plan: …`.
- [ ] No toques el baseline `202607270001_initial_schema.sql`: su SHA-256
      está fijado en `supabase/migrations/manifest.json` y cualquier edición
      falla el gate.
- [ ] Registra la migración al final de `supabase/schema.sql` con una línea
      `\ir migrations/<archivo>.sql`, en orden.
- [ ] ¿La migración crea una tabla con columna `organization_id`? Entonces:
  - [ ] agrégala a `config/tenant-isolation-tables.json` (lo fuerza
        `npm run test:tenant-isolation-tables`, que también exige
        `enable row level security` en cada tabla registrada);
  - [ ] el sembrado de canarios (`npm run seed:isolation-canaries`) inserta
        canarios de aislamiento automáticamente por cada tabla registrada;
        si tu tabla no admite sembrado genérico, añade un override en
        `TABLE_OVERRIDES` de `scripts/seed-isolation-canaries.ts`.
- [ ] ¿El SQL usa `auth.uid()`? Regla del ADR 0061, forzada por
      `npm run test:tenant-derivation`: está prohibido derivar organización
      o rol desde `auth.uid()` en políticas RLS o RPCs nuevos. Usa
      `public.current_organization_id()` y `public.current_member_role()`;
      `auth.uid()` solo se permite como captura del actor para auditoría
      (`current_actor_id`).
- [ ] ¿La migración emite un evento de dominio (outbox)? Extiende
      `contracts/domain-events.json` solo hacia adelante: nombre con versión
      `.vN`, sin renombrar eventos publicados, sin cambiar `aggregate` ni
      `requiredPayload`, sin eliminar campos opcionales existentes; el
      evento debe emitirse efectivamente desde el esquema. Lo fuerza
      `npm run test:event-contracts` contra `contracts/baselines/`.
- [ ] Añade una prueba SQL en `supabase/tests/<nombre>.sql` que termine
      siempre con `ROLLBACK` (patrón de `rls_isolation.sql`), y registra el
      script `test:<nombre>` en `package.json` como
      `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/<nombre>.sql`.
      Ver [`supabase/tests/README.md`](supabase/tests/README.md).
- [ ] Verifica antes del merge:

```bash
npm run test:migrations
# Con una base desechable:
npm run verify:connected
```

## Checklist: nueva capacidad o feature de UI

Las capacidades viven en `src/features/<capacidad>/` y se componen desde la
raíz `workspace`. Referencias: ADR 0021 (fronteras por capacidad), ADR 0024
(code-splitting con releases atómicos) y ADR 0025 (grafo ejecutable).

- [ ] Respeta las fronteras por capa de
      `config/architecture-boundaries.json`: `domain` no depende de nada;
      `features` solo importa de `app`, `application`, `domain`, `modules` y
      `shared`; las dependencias entre features se limitan a
      `allowedFeatureDependencies` (hoy solo `dashboard → invoicing`). Lo
      fuerza `npm run test:module-boundaries`.
- [ ] Carga la vista con `import()` dinámico desde `src/main.tsx`
      (code-splitting por ruta) y añádela a `featureSources` en
      `scripts/verify-feature-chunks.ts` para que quede en su propio chunk
      dentro del presupuesto de tamaño. Lo fuerza `npm run
      test:feature-chunks`, que corre sobre `dist/` después de `npm run
      build`.
- [ ] Expón la capacidad detrás de feature flag: `VITE_PILOT_CAPABILITIES`
      en el navegador y la tabla `feature_flags` por organización en
      Supabase. Configuración permanece accesible aunque la capacidad esté
      desactivada.
- [ ] Sube (nunca bajes) el ratchet de cobertura de `src/features/**` en
      `vitest.config.ts` si tu feature lo mejora. Lo fuerza
      `npm run test:coverage`.
- [ ] Añade una prueba de humo montando la vista bajo
      `LocalCobraClaroProvider` con un repositorio en memoria, siguiendo el
      patrón de `src/features/dashboard/DashboardView.test.tsx`
      (`// @vitest-environment jsdom`, `MemoryRepository`, harness con
      `useCobraClaro`).
- [ ] No introduzcas react-router, Redux, Zustand ni React Query: el router
      (`src/app/router.tsx`) y el estado (React Context en
      `src/application/providers/`) son propios por decisión del ADR 0060;
      necesitar loaders, prefetch o una cuarta fuente de verdad es un
      criterio de salida que se discute antes de codificar.
- [ ] Verifica antes del merge:

```bash
npm run test:module-boundaries
npm run test:coverage
npm run build && npm run test:feature-chunks
```

## Checklist: cambio en API o contratos

- [ ] Actualiza el OpenAPI correspondiente en `docs/openapi/`
      (`read-api-v1.yaml` para lecturas, `command-api-v1.yaml` para
      escrituras) y mantén la compatibilidad hacia atrás contra
      `docs/openapi/baselines/`. Lo fuerza `npm run test:api-contract`, que
      verifica ambos documentos, su compatibilidad y la autoridad de la API
      de comandos.
- [ ] Toda escritura de clientes oficiales pasa por la API de comandos con
      JWT (ADR 0045); la API de lectura es de solo lectura, versionada y con
      presupuesto HTTP (ADR 0011). No abras vías de escritura alternativas.
- [ ] Si el cambio afecta al SDK (`sdk/`), mantén la paridad con los
      contratos: `npm run test:sdk` ejecuta los tests de conformidad y
      paridad (`sdk/conformance.test.ts`, `sdk/contract-parity.test.ts`) y
      la verificación del paquete generado.
- [ ] Si el cambio emite o altera eventos de dominio, aplica la sección de
      migraciones: `contracts/domain-events.json` solo crece hacia adelante
      (`npm run test:event-contracts`; ver
      [`docs/DOMAIN_EVENTS.md`](docs/DOMAIN_EVENTS.md)).
- [ ] Verifica antes del merge:

```bash
npm run test:api-contract
npm run test:event-contracts
npm run test:sdk
```

## Checklist: nuevo evento de telemetría de cliente

La telemetría de activación, capabilities y Web Vitals alimenta el panel de
activación del piloto y viaja sin PII por contrato (ADR 0028). Hay DOS
allowlists que deben coincidir exactamente:

- navegador: `activationEventNames` en
  `src/domain/contracts/OperationalTelemetryGateway.ts`, `capabilities` en
  `src/app/telemetry/installCapabilityTelemetry.ts` y `supportedMetrics` en
  `src/app/telemetry/installWebVitalsTelemetry.ts`;
- espejo Deno: `activationEvents`, `capabilities` y `webVitalNames` en
  `supabase/functions/_shared/client-telemetry-contract.ts`, que valida la
  edge function `ingest-client-telemetry`.

Pasos:

- [ ] Añade el evento (o capability, o métrica) en ambas copias. Si editas
      una sola, la edge function rechaza eventos válidos o acepta inválidos
      y la activación se rompe en silencio:
      `shared/client-telemetry-parity.test.ts` (corre con `npm test`) debe
      fallar primero.
- [ ] No agregues PII: el payload se limita a `capability`, `event`,
      `operationId` y `releaseId`; la cuota distribuida por actor se valida
      con `npm run test:client-telemetry-quota`.
- [ ] Verifica el embudo resultante contra una base desechable con
      `npm run test:activation-funnel`.

## Qué NO hacer

- **No pongas secretos en variables `VITE_*`.** Todo lo `VITE_` se incrusta
  en el bundle público del navegador; los secretos viven en Vault y los
  gestiona el broker de credenciales (ADR 0061 c, y
  [`docs/BROWSER_SECURITY.md`](docs/BROWSER_SECURITY.md)).
- **No pongas lógica de negocio en pg_cron.** Los jobs de `supabase/cron/`
  solo disparan HTTP hacia edge functions vía
  `private.invoke_platform_worker` / `net.http_post` (ADR 0061 b).
- **No uses `new Date()` ni `crypto.randomUUID()` directos en dominio ni
  módulos.** El reloj (`now`) y los IDs (`createId`) se inyectan desde la
  raíz de composición (por ejemplo
  `src/application/providers/createLocalCobraClaroStore.ts`), para pruebas
  deterministas y semántica temporal regional (ADR 0005).
- **No bajes los umbrales de cobertura** de `vitest.config.ts`: son un
  ratchet, solo suben.
- **No relajes puertas blocking** ni las muevas a informational: RLS y
  aislamiento (`test:db`, `test:tenant-isolation-readiness`,
  `test:regional-tenant-isolation`), pagos e idempotencia
  (`test:collection-operations`, `test:customer-lifecycle`,
  `test:entitlements`, `test:entitlement-concurrency`), migraciones
  (`test:migration-policy`, `test:migration-upgrade`) y contratos
  (`test:api-contract`, `test:event-contracts`, `test:sdk`) bloquean
  siempre. La lista completa y el proceso para promover puertas están en
  [`docs/PILOT_GATES.md`](docs/PILOT_GATES.md).
- **No edites migraciones aplicadas ni el baseline**, y no rompas eventos
  de dominio publicados: ambos cambios son irreversibles para todos los
  tenants o para los integradores.

## Documentación profunda

- [`docs/PILOT_GATES.md`](docs/PILOT_GATES.md) — clasificación
  blocking/informational y promoción de puertas.
- [`docs/VERIFYING.md`](docs/VERIFYING.md) — detalle de cada puerta y suite.
- [`docs/PILOT_READINESS.md`](docs/PILOT_READINESS.md) — matriz de
  preparación del piloto.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arquitectura vigente;
  [`docs/ARCHITECTURE_V2.md`](docs/ARCHITECTURE_V2.md) y
  [`docs/ARCHITECTURE_2031.md`](docs/ARCHITECTURE_2031.md) para la visión.
- [`docs/TENANT_ISOLATION.md`](docs/TENANT_ISOLATION.md) — aislamiento
  multi-tenant y verificación.
- [`docs/DOMAIN_EVENTS.md`](docs/DOMAIN_EVENTS.md) — contratos de eventos.
- [`docs/READ_API_V1.md`](docs/READ_API_V1.md) y
  [`docs/COMMAND_API_V1.md`](docs/COMMAND_API_V1.md) — APIs públicas.
- [`docs/CLIENT_SDK.md`](docs/CLIENT_SDK.md) — SDK de cliente.
- [`docs/BROWSER_SECURITY.md`](docs/BROWSER_SECURITY.md) — seguridad del
  navegador y variables públicas.
- [`docs/COMMERCIAL_OPERATIONS.md`](docs/COMMERCIAL_OPERATIONS.md) — runbook
  operativo de trabajadores.
- [`supabase/tests/README.md`](supabase/tests/README.md) — convenciones de
  las pruebas SQL.
- ADRs de referencia: 0003 (expand/contract), 0005 (reloj regional), 0011
  (API de lectura), 0021–0028 (fronteras, code-splitting, grafo de módulos,
  telemetría), 0036 (ciclo de vida de API), 0045 (API de comandos), 0060
  (router y estado propios) y 0061 (puntos de salida de Supabase), en
  [`docs/ADRS/`](docs/ADRS/).
