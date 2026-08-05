# Puertas de gobernanza durante el piloto

Este documento clasifica las verificaciones de CI en dos grupos: las que
bloquean la integración (`blocking`) y las que durante el piloto solo reportan
(`informational`). La clasificación no reduce la protección del dinero, del
aislamiento multi-tenant ni de los contratos con integradores: esas puertas
jamás se relajan.

Una puerta informational se ejecuta en cada pull request y push, pero su paso
lleva `continue-on-error: true` y un nombre con el sufijo `(informational)` en
`.github/workflows/architecture-gates.yml`. Su fallo queda visible como
anotación en la corrida sin impedir el merge.

## Puertas blocking

Protegen dinero, aislamiento, idempotencia, migraciones y contratos. Ninguna
puede marcarse informational ni omitirse durante el piloto.

| Área | Scripts npm |
| --- | --- |
| Dinero, cartera e idempotencia | `test:collection-operations`, `test:customer-lifecycle`, `test:client-activity`, `test:commercial-operations`, `test:tax-document-pagination`, `test:api-clients`, `test:subscriptions`, `test:entitlements`, `test:entitlement-concurrency`, `test:messaging-provider`, `test:administrator-mfa`, `test:client-telemetry-quota`, `test:client-telemetry-quota-concurrency` |
| Aislamiento multi-tenant (RLS) | `test:db`, `test:tenant-isolation-readiness`, `test:regional-tenant-isolation`, `test:organization-provisioning`, `test:deployment-region` |
| Migraciones | `test:migration-policy`, `test:migration-upgrade` (agrupadas en `test:migrations`) |
| Contratos de eventos y API | `test:api-contract`, `test:event-contracts`, `test:sdk` |
| Núcleo de fuente y build | `lint`, `test:coverage`, `test:e2e`, `test:module-boundaries`, `test:edge-function-auth`, `test:browser-security`, `test:regional-probe`, `test:regional-provisioning-router`, `test:mobile:android`, `test:mobile:apple`, `test:commercial-worker-config`, `build`, `build:edge`, `test:release-artifact`, `test:provider-sandbox` |

Los agregadores `verify:source`, `verify:artifact` y `verify:connected` se
mantienen como interfaz única, pero su composición ya no es sinónimo de
blocking: `verify:artifact` incluye puertas informationales y
`verify:connected` se divide en `verify:connected:core` (blocking) y
`verify:connected:extended` (informational).

### Suites de evidencia fuera de `verify:connected:core` (resuelto)

Deuda ya resuelta: `verify:connected:core` ya no corre como un solo paso
mezclado. En el job `database` de `.github/workflows/architecture-gates.yml`
el paso core ejecuta únicamente las suites blocking y un paso separado
posterior, con `continue-on-error: true` y nombre con el sufijo
`(informational)`, ejecuta `verify:connected:extended` con el mismo entorno
del job.

`verify:connected:core` (blocking, 15 suites), en este orden:

- `test:db`, `test:collection-operations`, `test:customer-lifecycle`,
  `test:client-activity`, `test:tax-document-pagination`,
  `test:commercial-operations`, `test:api-clients`, `test:subscriptions`,
  `test:entitlements`, `test:messaging-provider`, `test:administrator-mfa`,
  `test:deployment-region`, `test:organization-provisioning`,
  `test:tenant-isolation-readiness`, `test:tenant-derivation-policies`.

`verify:connected:extended` (informational durante el piloto, 8 suites), en
este orden:

- `test:slo`, `test:dr`, `test:release`, `test:production-readiness`,
  `test:infrastructure-readiness`, `test:provider-credential-evidence`,
  `test:regional-analytics`, `test:activation-funnel`.

El agregador `verify:connected` ejecuta `test:migrations`,
`verify:connected:core` y `verify:connected:extended`, en ese orden.

## Puertas informational

Reportan en cada corrida sin bloquear el merge. Siguen siendo obligatorias
como evidencia antes de salir del piloto.

| Área | Scripts npm |
| --- | --- |
| Atestaciones de DR, infraestructura y credenciales | `test:dr-attestation-contract`, `test:infrastructure-contract`, `test:provider-credential-contract`, y el ciclo de evidencia `prepare:*` / `verify:dr-attestation` / `verify:provider-credential-attestation` / `record:*` |
| SBOM y política de dependencias | `test:sbom`, `test:dependency-policy` |
| Provenance de CI | `test:ci-provenance` |
| Topología de despliegue | `test:deployment-topology` |
| Portal de desarrolladores | `test:developer-portal` |
| Build reproducible | `test:reproducible-build` |
| Chunks de features | `test:feature-chunks` |
| Escala, rendimiento y zero-downtime | `test:performance`, `test:http-performance`, `test:target-scale`, `test:zero-downtime`, `test:restore` |

## Conjunto mínimo blocking del piloto

El mínimo blocking del piloto son estas cinco líneas. Todo lo que no aparece
aquí es informational durante el piloto, aunque se ejecute en cada corrida:
reporta como evidencia y solo se promueve a blocking al salir del piloto, con
el procedimiento de la sección siguiente.

Aunque el pipeline se vuelva lento o ruidoso, estas líneas permanecen
bloqueando siempre, en CI y en cualquier verificación manual:

1. **Núcleo de fuente**: `lint` y `test:coverage`. El ratchet de cobertura
   global y los umbrales de dominio, contratos compartidos y SDK impiden que
   el código crítico pierda protección de pruebas durante el piloto.
2. **RLS y aislamiento multi-tenant**: `test:db`,
   `test:tenant-isolation-readiness`, `test:regional-tenant-isolation`. Una
   fuga entre organizaciones es un incidente irreversible.
3. **Pagos e idempotencia**: `test:collection-operations`,
   `test:customer-lifecycle`, `test:entitlements`,
   `test:entitlement-concurrency` y las suites transaccionales de cartera. Un
   cobro duplicado o perdido no se corrige con un redeploy.
4. **Política y equivalencia de migraciones**: `test:migration-policy` y
   `test:migration-upgrade`. Una migración incorrecta corrompe la base
   canónica de todos los tenants a la vez.
5. **Contratos de eventos y API**: `test:api-contract`,
   `test:event-contracts`, `test:sdk`. Evitan rupturas silenciosas a
   integradores.

## Promover una puerta de informational a blocking

Al salir del piloto, cada puerta informational se promueve individualmente:

1. Verificar que la puerta lleva al menos dos semanas en verde en `main`
   (corridas de PR, push y programadas).
2. Confirmar que su evidencia existe en el entorno real, no solo en CI: las
   atestaciones se registran con `record:*` y los contratos de `config/`
   declaran requisitos, no evidencia.
3. Quitar `continue-on-error: true` y el sufijo `(informational)` del paso en
   `architecture-gates.yml`.
4. Mover la fila del script en este documento de la tabla informational a la
   tabla blocking.
5. Anunciar el cambio al equipo: a partir de ese merge, la puerta bloquea.

No se promueven puertas en lote ni por proximidad de fecha de salida del
piloto; cada una exige su propio historial en verde.

## Workflows periódicos o manuales

Estos workflows no se disparan en pull request ni en push, por lo que no
bloquean la integración y se dejan sin cambios. Su activación (variables,
secretos, runners y orden) está detallada en
[`PILOT_EVIDENCE_ACTIVATION.md`](PILOT_EVIDENCE_ACTIVATION.md).

| Workflow | Disparo | Rol durante el piloto |
| --- | --- | --- |
| `connected-e2e.yml` | Programado (lunes a viernes) y manual; requiere `CONNECTED_E2E_ENABLED` | E2E contra Supabase real |
| `production-readiness.yml` | Programado (cada 15 min) y manual; requiere `PRODUCTION_READINESS_MONITOR_ENABLED` | Monitor de evidencia de confiabilidad |
| `regional-slo-probes.yml` | Programado (cada 15 min) y manual; runners auto-hospedados; requiere `REGIONAL_PROBES_ENABLED` | Sondas regionales de SLO |
| `restore-drill.yml` | Programado (mensual, día 2) y manual; runner auto-hospedado; requiere `RESTORE_DRILL_ENABLED` | Simulacro de restauración |
| `pilot-activation.yml` | Programado semanal y manual; requiere `PILOT_ACTIVATION_CHECK_ENABLED` | Detecta ausencia de uso y de pagos en el tenant piloto |
| `whatsapp-sandbox.yml` | Programado semanal y manual; requiere `WHATSAPP_SANDBOX_ENABLED` | Verifica número y webhook; solo envía por despacho manual explícito |
| `target-scale.yml` | Solo manual; runner de capacidad dedicado | Gate de escala objetivo (2000 organizaciones) |
| `tenant-isolation-assessment.yml` | Programado semanal y manual; runners auto-hospedados; requiere `TENANT_ISOLATION_ASSESSMENT_ENABLED` | Atestación de aislamiento en producción. Aunque el aislamiento es blocking por criterio, esta evaluación opera sobre producción y nunca bloquea merges; su evidencia sigue siendo obligatoria |

## Si el pipeline supera ~15 minutos

Los gates pesados (`test:performance`, `test:http-performance`,
`test:target-scale`, `test:zero-downtime`, `test:restore`) ya son
informational, pero siguen consumiendo minutos de runner en cada PR. Si el
pipeline de `architecture-gates.yml` supera los quince minutos de forma
sostenida:

1. Mover esos pasos a un workflow nocturno (`schedule` diario) que ejecute la
   misma matriz sobre el commit de `main`, conservando sus variables de
   entorno y umbrales.
2. Mantener en PR únicamente una versión reducida (por ejemplo
   `SCALE_ORGANIZATIONS=20`) o eliminarlos del pipeline de PR por completo.
3. Tratar un fallo del nocturno como incidente de atención al día siguiente,
   no como deuda silenciosa: se revisa antes del siguiente merge del día.

Los gates blocking no se mueven al nocturno bajo ninguna circunstancia: su
valor está en rechazar el cambio antes del merge, no en detectarlo después.
