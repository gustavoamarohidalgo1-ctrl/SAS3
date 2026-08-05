# Verificación y puertas de evidencia

`verify:source`, `verify:artifact` y `verify:connected` separan controles de
código, controles del paquete generado y evidencia que requiere
infraestructura. Este documento detalla cada puerta y cada suite; la lista
rápida de comandos está en el [`README.md`](../README.md#validar).

## Puertas de código (`verify:source`)

Los dos gates arquitectónicos comprueban el grafo de dependencias sin ciclos y
que las capacidades de interfaz permanezcan en artefactos dinámicos
distintos dentro de sus presupuestos de tamaño.
La cobertura se publica como reporte HTML local en `coverage/` y CI impide
retroceder por debajo de la línea base global y de los umbrales reforzados para
dominio, contratos compartidos y SDK.
El porcentaje global funciona como ratchet; dominio monetario, SDK y contratos
compartidos conservan umbrales independientes orientados al riesgo.
La ronda de preparación del piloto elevó el ratchet global a 63% de sentencias,
59% de ramas, 66% de funciones y 64% de líneas; las capacidades de interfaz
tienen además mínimos propios de 65/52/62/65. Se aumentan con pruebas de
comportamiento, no excluyendo archivos de producción del reporte.

`npm run test:migration-policy` protege la línea base y el flujo
expand–contract. `npm run test:tenant-isolation-tables` exige que toda tabla
con `organization_id` esté registrada en `config/tenant-isolation-tables.json`
y tenga RLS habilitado; forma parte de `verify:source`. `npm run
test:tenant-derivation` hace cumplir el ADR 0061: las migraciones nuevas no
pueden derivar organización o rol desde `auth.uid()` fuera de
`current_organization_id()`/`current_member_role()`. `npm run
test:api-contract` y `npm run test:event-contracts` evitan rupturas
silenciosas para integradores.

## Puertas de artefacto (`verify:artifact`)

El build incluye el snapshot canónico de las migraciones antes de firmar el
manifiesto. `test:reproducible-build` repite el build y exige manifiestos
idénticos. El gate de release verifica el inventario exacto y el SHA-256 de
cada archivo generado.
El SBOM CycloneDX enumera únicamente las dependencias necesarias en runtime.
La política asociada exige licencias aprobadas, hashes y avisos de terceros.
El gate móvil Apple compila el paquete nativo y ejecuta veinte comprobaciones
de cifrado autenticado, atomicidad, aislamiento y leases.
`public/_headers` declara CSP estricta, aislamiento de frames, política de
permisos y caché inmutable para assets. El proveedor de hosting debe aplicar
este archivo o configurar encabezados equivalentes.

## Puertas conectadas (`verify:connected`)

`verify:connected` ejecuta primero política y equivalencia de migraciones y
después los contratos SQL/RLS. Se divide en `verify:connected:core` (gates
bloqueantes: RLS, dinero, idempotencia) y `verify:connected:extended`
(evidencia informational durante el piloto; ver
[`PILOT_GATES.md`](PILOT_GATES.md)). En CI, ambos reutilizan la
instancia PostgreSQL efímera inicializada por el job para mantener una sola
lista autoritativa de pruebas conectadas.

El aplicador de migraciones es idempotente y registra cada archivo en
`private.schema_migrations` con su checksum: re-aplica solo pendientes y
aborta ante deriva de una migración ya aplicada. `npm run test:migrations`
compara una instalación canónica con otra creada exclusivamente desde
migraciones.

## Contexto operativo

Los fallos críticos se normalizan con códigos estables y una referencia de
operación. La telemetría correlaciona únicamente release, capacidad, código,
UUID y condición de reintento; no acepta mensajes libres ni datos personales.

La navegación productiva usa la intersección de dos autoridades: capacidades
incluidas en el build y `feature_flags` efectivos para la organización. Un flag
organizacional prevalece sobre el global; el global puede usar
`config.rolloutPercentage` para un canary determinista por organización. Una
ruta deshabilitada falla cerrado hacia la primera capacidad permitida.

## Suites individuales

### Extremo a extremo y configuración del piloto

`npm run test:e2e` recorre en Chromium de escritorio y móvil los flujos
críticos e incluye auditoría automática de accesibilidad con axe. En CI añade
Firefox y WebKit.
`npm run test:e2e:supabase` es una puerta separada para un tenant desechable:
arranca el frontend en modo productivo, autentica un usuario real, carga su
organización mediante RLS y verifica el cierre de sesión. Falla antes de
arrancar si faltan URL, clave publicable, región, release o credenciales E2E;
el flujo local nunca se presenta como evidencia del backend conectado.

`npm run verify:pilot:local` agrupa la preparación verificable que no necesita
una base externa; incluye la puerta legal, que permanece roja hasta que la
asesoría local registre evidencia vigente. `npm run verify:pilot:connected`
aplica migraciones pendientes y ejecuta las puertas conectadas más el E2E real.
Debe apuntar únicamente al proyecto piloto autorizado; las bases auxiliares de
equivalencia siguen usando prefijos desechables.

`npm run check:whatsapp-sandbox` comprueba el número de Meta y el challenge del
webhook con timeouts acotados. El envío está apagado por defecto y requiere
`WHATSAPP_SANDBOX_SEND=true` junto con destinatario y plantilla explícitos.

### Aislamiento y privacidad regional

Con una instancia PostgreSQL/Supabase local preparada, `npm run test:db`
comprueba aislamiento RLS y atomicidad del pago usando dos organizaciones.
`npm run test:client-activity` comprueba paginación estable, aislamiento entre
organizaciones, minimización de datos, el agregado semanal y SQLSTATE públicos.
`npm run test:deployment-region` verifica identidad inmutable, configuración
idempotente y rechazo de organizaciones colocadas en otra región.
`npm run test:organization-provisioning` verifica alta atómica del tenant,
owner, idempotencia, tax ID normalizado, auditoría y Outbox.
`npm run test:regional-provisioning-router` verifica selección de proyecto,
contrato sin región, transporte acotado y redacción de fallos.
`npm run test:tenant-isolation-readiness` verifica el contrato regional de
cero fugas, consistencia de políticas, privacidad e inmutabilidad.
`npm run test:regional-tenant-isolation` valida el arnés HTTP bidireccional que
ejercita tablas, escrituras canario, RPC y rechazo de selectores de empresa.
`npm run test:regional-analytics` verifica cohortes mínimas, supresión por
dominancia, redondeo monetario, no recalculabilidad y permisos privados.
El assessment regional de aislamiento siembra antes sus filas canario con
`npm run seed:isolation-canaries`, idempotente y alimentado por el mismo
manifiesto de tablas.

### Dinero e idempotencia

`npm run test:financial-control-plane` cubre aprobaciones duales, ledger,
devoluciones, reglas y anclaje. `npm run test:financial-production-operations`
añade liquidaciones, costos/impuestos, tope acumulativo, circuit breaker,
políticas explicables, cierre y exportación. `npm run test:financial-invariants`
ejecuta casos generativos y comprueba que quitar una guarda crítica del SQL
rompa la prueba. `npm run test:operational-intelligence-platform` valida
bandeja sincronizada, backtest, experimento, JIT, integrador, preferencias,
retención, calendario fiscal, portal, modelo, continuidad y entrega
idempotente. `npm run build:edge` incluye los 29 handlers.

`npm run test:enterprise-experience` valida workspaces por rol, guardas de
contacto, operaciones masivas con aprobación y reversión, excepciones
financieras, identidad empresarial, acceso condicional, clasificación,
exportaciones protegidas, extensiones, webhooks, métricas, feedback de portal y
recorridos sintéticos sin éxitos simulados.

`npm run test:strategic-expansion-platform` valida casos, grafo hash, visitas,
conectores sin secretos, evidencia comunicacional, siete estrategias
financieras, inteligencia, simulación no causal, privacidad, SecOps, capacidad,
operación de producto, perfil AAA, idempotencia, aprobación separada y RLS.

`npm run test:next-evolution-control-plane` valida activaciones con evidencia,
bandeja unificada, timeline de casos e incidentes, alertas deduplicadas,
recomendaciones humanas, políticas simuladas, parser sin SQL dinámico, forecast
no causal, campo offline, modelos, marketplace, país, rentabilidad, auditorías
asistivas, aprobación dual e aislamiento RLS.

`npm run test:collection-operations` comprueba que tareas, disputas y
estrategias muten de forma idempotente, auditada y con eventos Outbox.
`npm run test:customer-lifecycle` incluye la idempotencia y trazabilidad del
consentimiento de WhatsApp además del ciclo de clientes.
La bandeja tributaria usa `tax_document_page_v1`, orden estable por
`created_at/id`, cursor opaco y páginas de hasta cien filas. La suite conectada
verifica que páginas consecutivas no repitan filas ni crucen organizaciones.
`npm run test:api-clients` verifica secretos privados, scopes, cuota,
expiración, rotación y revocación.

### Evidencia SLO y DR

`npm run test:slo` verifica la evidencia regional agregada, presupuesto de
error, cobertura, privacidad, inmutabilidad y retención.
`npm run test:dr` verifica cálculo y evaluación regional de RTO/RPO,
idempotencia, privacidad, inmutabilidad y retención de simulacros.
`npm run test:dr-attestation-contract` verifica el handoff productivo ligado a
topología y release, regiones exactas, timestamps, URLs y registro de brechas.
`npm run test:restore` requiere además una base destino vacía llamada
`cobraclaro_restore_*` y valida una restauración completa. El workflow
`restore-drill.yml` lo ejecuta mensualmente de forma programada cuando la
variable `RESTORE_DRILL_ENABLED` está activa y registra la evidencia del
simulacro.
`npm run verify:pilot:continuity` agrupa esa restauración y el contrato DR; no
declara continuidad productiva hasta registrar observaciones reales de PITR y
failover regional conforme a [`DR_ATTESTATION.md`](DR_ATTESTATION.md).
`npm run test:zero-downtime` mantiene tráfico entre dos instancias de API,
promueve una candidata, comprueba el rollback y registra evidencia de CI. La
evidencia productiva usa umbrales más estrictos descritos en
[`RELEASE_EVIDENCE.md`](RELEASE_EVIDENCE.md).
`npm run test:regional-probe` valida el colector de las 40 series SLI. La
activación de los cinco runners externos está descrita en
[`REGIONAL_PROBES.md`](REGIONAL_PROBES.md).
`npm run check:production-readiness` combina SLO, DR, topología multi-zona,
credenciales de proveedores, colocación regional, aislamiento multiempresa y
releases productivas; falla tanto ante una brecha como cuando la evidencia es
insuficiente.

### Escala

`npm run test:target-scale` genera 2,000 organizaciones regionales, 10 millones
de facturas y comprueba volumen PEN, RLS y percentiles. Requiere una base nueva
`cobraclaro_scale_*`, runner dedicado y al menos 20 GB libres.
