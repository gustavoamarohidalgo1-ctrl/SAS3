# Activación de la evidencia operativa del piloto

Los workflows de evidencia operativa están desactivados por defecto: cada job
exige una variable de repositorio exactamente igual a `true`. Este documento
es el checklist de activación; no modifica los workflows ni clasifica puertas
(la clasificación blocking/informational vive en
[`PILOT_GATES.md`](PILOT_GATES.md)).

Ninguna variable se activa antes de tener la evidencia local en verde contra
la base del piloto. Activar un monitor sin evidencia solo produce
`insufficient_evidence` o fallos programados.

## Paso 0: evidencia previa contra la base del piloto

Con `DATABASE_URL` apuntando a la base del piloto (o a una desechable
equivalente) y las migraciones aplicadas:

```bash
npm run bootstrap:pilot:verify   # aplica migraciones y prueba RLS
npm run verify:connected         # core blocking + extended informational
```

Y como `service_role`, los evaluadores que los workflows alimentan:

```sql
select public.evaluate_api_slo(clock_timestamp(), interval '1 hour');
select public.evaluate_tenant_isolation_readiness(
  'production', clock_timestamp(), interval '31 days');
select public.evaluate_production_reliability(clock_timestamp());
```

Antes de activar nada, los dos primeros devuelven `insufficient_evidence` (no
hay sondas ni atestaciones) y `evaluate_production_reliability` devuelve
`productionReady=false`: es el estado esperado, no una falla.

## Orden de activación

1. `connected-e2e.yml` — el más barato: runner hospedado por GitHub, valida un
   tenant real de punta a punta.
2. `regional-slo-probes.yml` — la evidencia SLO se acumula con el tiempo: el
   SLO productivo exige 30 días continuos, así que conviene arrancarlo cuanto
   antes.
3. `tenant-isolation-assessment.yml` — semanal; exige canarios sembrados y
   credenciales canario por región.
4. `restore-drill.yml` — mensual; exige una base destino vacía dedicada.
5. `production-readiness.yml` — el último: compone la evidencia de todos los
   anteriores. Activarlo antes solo produce salida 2 (evidencia insuficiente).

En paralelo, `pilot-activation.yml` observa la adopción del tenant y
`whatsapp-sandbox.yml` detecta deriva de credenciales/webhook cuando mensajería
forma parte del alcance. Sus fallos programados abren un issue deduplicado por
medio de `scheduled-failure-alert.yml`.

## `connected-e2e.yml` (E2E contra Supabase real)

- Variable: `CONNECTED_E2E_ENABLED=true`.
- Runner: `ubuntu-latest` (hospedado por GitHub).
- Environment: `supabase-integration`.
- Secretos: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `E2E_USER_EMAIL`,
  `E2E_USER_PASSWORD`.
- Variable adicional: `DATA_REGION`.
- Ejecuta `npm run test:e2e:supabase`: falla antes de arrancar si falta
  cualquier credencial, región o release; el usuario E2E pertenece a un tenant
  desechable.

## `regional-slo-probes.yml` (40 series SLI)

- Variable: `REGIONAL_PROBES_ENABLED=true`.
- Runners: uno por país, auto-hospedados, con las etiquetas simultáneas
  `self-hosted`, `cobraclaro-probe` y la etiqueta física `probe-pe`,
  `probe-co`, `probe-ec`, `probe-cl` o `probe-mx`. No pueden vivir en la misma
  red o proveedor que la API.
- Environments: `production-probe-PE`, `-CO`, `-EC`, `-CL` y `-MX`.
- Secretos por environment: `API_BASE_URL`, `SLO_INGEST_URL`,
  `SLO_PROBE_JWT`, `SLO_PROBE_API_KEY`, `SLO_INGEST_SHARED_SECRET`. El JWT y la
  API key se limitan a una organización sintética sin PII, con scopes de
  lectura y credencial `production` (`X-API-Environment: production`); el
  secreto de ingesta es exclusivo de este flujo.
- Ejecuta `tsx scripts/run-regional-slo-probe.ts` (8 series por país).
- Antes de activar la variable: una corrida manual por país y confirmación de
  ocho ingestas; después, una hora completa en verde antes de usar el SLO.
  Procedimiento completo en [`REGIONAL_PROBES.md`](REGIONAL_PROBES.md) y
  [`OBSERVABILITY.md`](OBSERVABILITY.md).

## `tenant-isolation-assessment.yml` (atestación semanal de aislamiento)

- Variables: `TENANT_ISOLATION_ASSESSMENT_ENABLED=true` y
  `PRIVILEGED_BYPASS_REVIEW_DIGEST` (digest vigente de la revisión de bypass
  privilegiado).
- Runners: auto-hospedados con las etiquetas `self-hosted`,
  `cobraclaro-isolation` e `isolation-south-america-west` o
  `isolation-north-america`.
- Environments: `production-isolation-south-america-west` y
  `production-isolation-north-america`.
- Secretos: `SUPABASE_URL`, `READ_API_BASE_URL`, `SUPABASE_ANON_KEY`,
  `ISOLATION_API_KEY`, `ISOLATION_TENANT_A_ORGANIZATION_ID`,
  `ISOLATION_TENANT_A_JWT`, `ISOLATION_TENANT_B_ORGANIZATION_ID`,
  `ISOLATION_TENANT_B_JWT`, `ISOLATION_WRITE_PROBES_JSON`,
  `ISOLATION_RPC_PROBES_JSON`, `ISOLATION_TARGET_DATABASE_URL` (limitada a
  `tenant_isolation_policy_snapshot`) e `ISOLATION_EVIDENCE_DATABASE_URL`
  (limitada al registro de evidencia).
- Primera acción del workflow: `npm run seed:isolation-canaries` (idempotente;
  también puede ejecutarse manualmente con las mismas variables).
- El workflow fija `ISOLATION_ALLOW_PRODUCTION=true`; sin las dos ejecuciones
  regionales reales el evaluador mantiene `productionReady=false`.
- Detalle en [`TENANT_ISOLATION.md`](TENANT_ISOLATION.md).

## `restore-drill.yml` (simulacro mensual de restauración)

- Variable: `RESTORE_DRILL_ENABLED=true`.
- Runner: auto-hospedado con las etiquetas `self-hosted` y `cobraclaro-dr`.
- Environment: `restore-drill`.
- Secretos: `RESTORE_DRILL_SOURCE_DATABASE_URL`,
  `RESTORE_DRILL_TARGET_DATABASE_URL` y `RESTORE_DRILL_EVIDENCE_DATABASE_URL`.
- La base destino debe estar vacía, llamarse `cobraclaro_restore_*` y ser
  distinta de la fuente; el script rechaza etiquetar el simulacro como
  producción.
- Ejecuta `npm run test:restore` y registra la evidencia en la base de
  evidencia.

## `production-readiness.yml` (monitor agregado, cada 15 min)

- Variable: `PRODUCTION_READINESS_MONITOR_ENABLED=true`.
- Runner: `ubuntu-latest` (hospedado por GitHub).
- Environment: `production-control-plane`, protegido y con responsables.
- Secreto: `CONTROL_PLANE_DATABASE_URL`, conexión dedicada capaz de asumir
  únicamente el rol operativo necesario.
- Ejecuta `bash scripts/check-production-readiness.sh`: salida 0 saludable,
  1 brecha, 2 evidencia insuficiente, 3 respuesta desconocida.
- Estado agregado en [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md).

## Alertas de fallos programados

`scheduled-failure-alert.yml` abre un issue cuando falla una corrida programada
o manual de: Monthly restore drill, Regional tenant isolation assessment,
Regional production SLO probes, Target scale gate, Canary seed validation,
Pilot activation health check y WhatsApp sandbox health. No requiere variables
ni secretos, pero solo reacciona una vez que el archivo existe en la rama por
defecto. Los fallos de `production-readiness.yml` y `connected-e2e.yml` no abren
issues: su notificación hacia el canal de guardia se configura aparte, como
pide [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md).

## `whatsapp-sandbox.yml` (salud del canal)

- Variable: `WHATSAPP_SANDBOX_ENABLED=true`.
- Environment protegido: `whatsapp-sandbox`.
- Secretos: `META_WHATSAPP_TOKEN`, `META_PHONE_NUMBER_ID`,
  `META_VERIFY_TOKEN` y, solo para un envío manual,
  `WHATSAPP_SANDBOX_RECIPIENT`.
- Variables: `META_GRAPH_API_VERSION`, `WHATSAPP_WEBHOOK_URL`,
  `WHATSAPP_SANDBOX_TEMPLATE` y `WHATSAPP_SANDBOX_LANGUAGE`.
- El cron semanal verifica número y challenge, pero nunca envía. Únicamente un
  `workflow_dispatch` con `send_message=true` puede enviar la plantilla al
  número sintético autorizado.
