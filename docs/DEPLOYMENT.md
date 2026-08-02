# Despliegues sin interrupción

## Gate obligatorio

`.github/workflows/architecture-gates.yml` se ejecuta en pull requests, cambios
a `main`, manualmente y cada semana. Un cambio no es desplegable si falla:

- instalación reproducible con `npm ci`;
- lint, pruebas, build y presupuestos de chunks por capacidad;
- empaquetado de todas las Edge Functions, incluidos workers regionales;
- contrato OpenAPI versionado y sin parámetros de organización;
- compatibilidad retrospectiva de OpenAPI contra su línea base inmutable;
- ciclo de vida de API coherente entre runtime, OpenAPI, probes y smoke tests;
- registro de eventos versionado y compatible con sus consumidores;
- cadena de migraciones ordenada, inmutable y equivalente al esquema canónico;
- credenciales de API: aislamiento, scopes, cuota, expiración, rotación y
  revocación;
- contrato e invariantes de evidencia SLO regional sin PII;
- evidencia DR privada, inmutable y evaluada en las dos regiones;
- contrato DR que deriva RTO/RPO y liga ambas regiones a topología y release;
- auditoría de dependencias productivas;
- creación completa del esquema en PostgreSQL 15;
- aislamiento RLS, idempotencia, colas y Outbox;
- backup y restauración en una base nueva;
- invariantes restauradas de RLS, RPCs y registros inmutables.
- perfiles SQL y HTTP con percentiles y cero errores.
- transición blue/green bajo tráfico continuo y rollback comprobado;
- evidencia privada de release con disponibilidad, p95 e interrupción.
- topología de despliegue con propietario único por evento y Edge Function;
- hashes de fuentes coherentes para web, base de datos y unidades Edge.

El workflow prueba que el artefacto es candidato; no afirma que producción fue
desplegada.

El gate operativo de CI levanta dos instancias de la API, enruta tráfico hacia
la candidata y ejecuta el rollback hacia la anterior. Registra el resultado
como `environment=ci`; los criterios y la ingesta productiva están en
`docs/RELEASE_EVIDENCE.md`.

El gate completo de 2,000 organizaciones/10 millones de facturas vive en
`.github/workflows/target-scale.yml`. Es manual y requiere el runner
`cobraclaro-capacity` con al menos 20 GB libres; no forma parte de cada release
porque su construcción es I/O-bound. Un resultado verde valida capacidad local
del artefacto, no despliegue ni SLO regional.

## Estrategia expandir–migrar–contraer

La fuente de despliegue es `supabase/migrations/`; `schema.sql` es solo un
cargador `psql` que aplica esa secuencia en orden. Para revisar el esquema en
un solo archivo genere `dist/schema-snapshot.sql` con
`npx tsx scripts/generate-schema-snapshot.ts`. La primera migración y
su SHA-256 están fijados en `supabase/migrations/manifest.json`. Nunca se edita
una migración aplicada: toda evolución crea un archivo posterior.

Cada archivo declara `-- migration-mode: expand` o `contract`. El gate
`npm run test:migration-policy` rechaza DDL destructivo durante expansión. Una
contracción exige además aprobación, release compatible mínimo, evidencia de
backup y plan de rollback en sus encabezados. `npm run test:migrations`
reconstruye dos bases nuevas y compara tanto el catálogo SQL como las semillas.

Los cambios de base de datos que afectan código desplegado usan al menos dos
entregas:

1. **Expandir:** agregar columnas/tablas/índices compatibles y mantener la forma
   anterior.
2. **Migrar:** desplegar código que entiende ambas formas y ejecutar backfill en
   lotes idempotentes.
3. **Cambiar:** activar lectura nueva mediante feature flag y observar SLO.

Los flags de capacidades admiten `config.rolloutPercentage` entre 0 y 100. La
selección se deriva de un hash estable de la organización, por lo que una
organización no cambia de cohorte entre solicitudes. Un registro específico de
la organización tiene precedencia sobre el flag global.
4. **Contraer:** retirar la forma antigua en una entrega posterior, después de
   verificar que ningún consumidor la usa.

No se renombra o elimina una columna en la misma entrega que deja de usarla. Los
índices grandes se crean concurrentemente en una migración fuera de una
transacción cuando el proveedor lo permita.

## Secuencia de release

1. Confirmar gates verdes y revisar cambios de contrato/eventos.
2. Aplicar primero la expansión compatible de base de datos.
3. Desplegar Edge Functions compatibles con la versión anterior.
4. Subir todos los assets con hash del frontend y verificar el manifiesto.
5. Verificar `deployment-topology.json`: web/base permanecen atómicos y solo
   las unidades marcadas `deployableIndependently` pueden publicarse solas.
6. Servir `/developers/`, verificar que su OpenAPI coincide con la fuente y que
   no contiene scripts o recursos externos.
7. Comparar `release-manifest.sha256` con la evidencia confiable de CI,
   recalcular cada artefacto y publicar el HTML solo cuando todos los chunks de
   esa versión sean accesibles.
8. Ejecutar smoke tests de login, cada ruta lazy, cartera y un comando
   idempotente.
9. Observar errores, p95, Outbox y cola durante al menos 15 minutos.
10. Activar el feature flag por organizaciones piloto.
11. Ampliar gradualmente o revertir la bandera.

Los assets con hash usan caché inmutable. No se eliminan los chunks de la
versión anterior hasta terminar la ventana de caché y rollback (mínimo ocho
días). El HTML y el service worker no usan caché inmutable. Publicar el HTML
antes que sus chunks puede romper una navegación lazy; borrar assets antiguos
puede romper pestañas abiertas o una reversión.

Como defensa adicional, el navegador escucha `vite:preloadError`. El primer
fallo de import dinámico recarga la página una sola vez por `VITE_RELEASE_ID` y
sesión para adoptar el HTML vigente. Si el mismo release vuelve a fallar, el
evento llega a `CapabilityBoundary` y la persona conserva el shell y la sesión;
no existe un ciclo de recargas. Esta defensa no sustituye la publicación
atómica ni la retención mínima de ocho días.

El service worker usa una allowlist: solo cachea `/assets/*`, `/`, icono y
webmanifest del mismo origen. APIs, Edge Functions, mutaciones y respuestas
cross-origin quedan fuera de Cache Storage. El registro incluye
`VITE_RELEASE_ID` en la URL del worker para refrescar el shell en cada release.

`npm run build` genera `release-manifest.json` y su sidecar SHA-256.
`npm run test:release-artifact` rechaza archivos faltantes, extras, alterados,
políticas de caché incorrectas o una mezcla de chunks. El digest del sidecar se
guarda con la evidencia de CI y se compara antes del cambio de tráfico. Esto
detecta corrupción o mezcla accidental; la firma de procedencia del artefacto
se genera con OIDC en las ejecuciones de `main` y manuales. Antes de promover:

```bash
gh attestation verify dist/release-manifest.json -R ORGANIZACION/REPOSITORIO
npm run test:release-artifact
npm run test:sbom
npm run test:dependency-policy
```

El primer comando verifica identidad y procedencia; el segundo recorre el
grafo de hashes hasta cada archivo; el tercero valida el inventario CycloneDX
del runtime. El workflow crea una segunda atestación SBOM asociada al mismo
manifiesto. Los repositorios privados o internos requieren GitHub Enterprise
Cloud para publicar atestaciones. Una ejecución local no crea una firma.

La política de dependencias exige licencia aprobada, SHA-512 y aviso legal
para cada componente runtime. Tanto `cobraclaro.cdx.json` como
`THIRD_PARTY_NOTICES.txt` deben viajar con la release y coincidir con sus
hashes; una licencia nueva requiere revisión explícita, no una excepción
silenciosa.

Los smoke tests recorren todas las capacidades lazy y verifican que no aparezca
el fallback de `CapabilityBoundary`. El evento
`cobraclaro:capability-error` contiene solo el identificador de capacidad y
el bridge lo entrega a `ingest-client-telemetry` junto con la release pública.
La función revalida la sesión y agrega la región en servidor; no se envían el
error, la URL completa ni datos de la organización. El despliegue productivo
configura el sink, una alerta por incremento y cuota en el gateway.

`read-api-v1` requiere `SUPABASE_SERVICE_ROLE_KEY` únicamente para validar API
keys mediante las funciones de autorización y lectura de propósito fijo. La
configuración
`supabase/config.toml` establece `verify_jwt=false` para que el gateway acepte
JWT y API keys; por ello no debe desplegarse una versión que omita la
autenticación interna. El secreto de service role nunca se expone al frontend.

`command-api-v1` aplica la política opuesta: solo acepta JWT de usuario y usa
`SUPABASE_ANON_KEY`; nunca recibe service role. Como `verify_jwt=false`, debe
conservar `auth.getUser()` antes de leer el body o invocar un RPC. Configurar
`COMMAND_API_ALLOWED_ORIGIN` con el origen exacto del cliente web y
`DEPLOYMENT_REGION` en cada región. Los clientes nativos sin cabecera `Origin`
no dependen de CORS.

El build publica `dist/sdk` como parte de la misma release. No promover una
versión si `npm run test:sdk` detecta dependencias runtime, archivos extra,
acoplamiento a React/Supabase, almacenamiento implícito o más de 30 KiB. La
aplicación móvil debe fijar una release atestada del SDK; no debe descargar
“latest” dinámicamente.

Supabase Auth debe tener TOTP habilitado. Después de aplicar la migración
`202607270014`, toda mutación sensible de un miembro `owner/admin` exige que el
JWT incluya `aal=aal2`; desplegar primero la interfaz sin habilitar TOTP
dejaría a los administradores en modo de solo lectura. El smoke test ejecuta
`npm run test:administrator-mfa` y comprueba rechazo en AAL1 y éxito en AAL2.

La migración del sandbox se aplica antes que la Edge Function. Credenciales
`sandbox` resuelven scopes, cuota y moneda en PostgreSQL, pero sus respuestas
se generan en el adaptador sintético. El RPC autoritativo las rechaza incluso
si un consumidor antiguo intenta invocarlo directamente. Antes de promover se
prueban por HTTP una clave `production` y una `sandbox`, verificando
`X-API-Environment` y `data.sandbox=true`.

`ingest-slo-window` requiere `SLO_INGEST_SHARED_SECRET`; debe ser aleatorio,
dedicado y rotado sin compartirlo con workers o integradores. La función valida
ese secreto internamente porque `verify_jwt=false`. `read-api-v1` debe declarar
`DEPLOYMENT_REGION` para que sus logs estructurados identifiquen la región sin
inferirla de datos de clientes. Ninguno de estos valores usa prefijo `VITE_`.

`ingest-client-telemetry` requiere `DEPLOYMENT_REGION` y
`CLIENT_TELEMETRY_ALLOWED_ORIGIN`. Revalida el JWT del navegador y no usa
service role. El build recibe `VITE_RELEASE_ID` con el identificador inmutable
del artefacto; es metadata pública y debe coincidir con la release desplegada.
La función limita 20 eventos por minuto y sesión dentro de cada instancia,
expone cabeceras `X-RateLimit-*` y responde `429` con `Retry-After`. El gateway
PostgreSQL aplica además la misma cuota de forma atómica por `auth.uid()` entre
instancias. La migración debe ejecutarse antes de desplegar la Edge Function;
si el RPC no está disponible, la telemetría falla cerrada sin afectar la
operación financiera.

`process-regional-analytics` también declara `verify_jwt=false`, pero exige
`WORKER_SECRET_PROCESS_REGIONAL_ANALYTICS` con comparación constante antes de aceptar un mes. El
programador conserva el secreto fuera del frontend, invoca únicamente después
del séptimo día y no reutiliza el secreto de ingesta SLO.

Después del despliegue se configuran sondas externas en PE, CO, EC, CL y MX.
Antes de afirmar el SLO se verifica una ingesta por país, la evaluación fresca
de 1 hora y la entrega efectiva de alertas. La operación se detalla en
`docs/OBSERVABILITY.md`.

## Colocación regional

Cada proyecto de datos debe declarar una sola región física. El router de
provisionamiento solo puede crear una organización en el proyecto que
corresponda a `country_packs.data_region`. Las restricciones del esquema evitan
configuraciones lógicas contradictorias, pero no demuestran por sí solas dónde
reside el almacenamiento.

Antes del primer tenant, el pipeline ejecuta
`configure_deployment_identity` como se describe en
`docs/REGIONAL_PLACEMENT.md`. La identidad es inmutable y el trigger de
`organizations` bloquea altas o traslados cruzados. El frontend conectado debe
publicar la misma región en `VITE_DATA_REGION`; una discrepancia impide cargar
el workspace.

Las altas usan exclusivamente `provision_organization` según
`docs/ORGANIZATION_PROVISIONING.md`. El caller aporta país e identidad mínima,
pero no región, moneda o zona horaria. Organización, owner, auditoría y Outbox
se confirman en la misma transacción.

El control plane invoca `provision-organization` con
`PROVISIONING_SHARED_SECRET`. Su directorio secreto debe declarar exactamente
los dos proyectos regionales; el pipeline prueba PE/CO/EC/CL contra el sur y MX
contra el norte antes de habilitar onboarding.

Antes de habilitar un país se exige evidencia de:

- proyecto y backups ubicados en la región aprobada;
- DNS/API routing hacia ese proyecto;
- secretos y workers desplegados dentro de la misma frontera;
- restauración ejecutada en una región compatible;
- prueba sintética que rechace provisionamiento en otra región.

El pipeline del proveedor entrega esa observación mediante el contrato de
`docs/INFRASTRUCTURE_ATTESTATION.md`. Debe prepararla contra el
`infrastructure-contract.json` y el manifiesto exacto de la release antes de
registrarla. Producción rechaza evidencia `ci://`, una sola región, zonas
duplicadas, controles falsos y artefactos modificados.

Cada trimestre, el pipeline del proveedor prepara el simulacro PITR o failover
de ambas regiones mediante `docs/DR_ATTESTATION.md`. El artefacto debe
corresponder a `dr-recovery-contract.json`, `infrastructure-contract.json` y al
manifiesto exacto de la release. Después se registra con
`record:dr-attestation`; una brecha válida también se persiste para que no pueda
ocultarse. El release no puede presentar preparación DR si
`evaluate_dr_readiness('production', ...)` devuelve `insufficient_evidence` o
`breached`. El `pg_dump` ejecutado por CI solo registra `logical_dump` en
entorno `ci`; su script prohíbe etiquetarlo como producción.

El worker tributario requiere `WORKER_SECRET_PROCESS_TAX_SYNC` y el broker regional o,
solo durante transición, `TAX_PROVIDER_CREDENTIALS`. La sincronización comienza
con `tax_sync_v1=false`; se
activa por organización después de configurar `tax_connections`, comprobar el
gateway canónico y ejecutar un lote sintético sin PII real.

El worker bancario requiere su propio `WORKER_SECRET_PROCESS_BANK_SYNC` y el broker o
`BANK_PROVIDER_CREDENTIALS` transitorio. `bank_sync_v1` comienza en `false`; se activa por
organización después de configurar `bank_connections`, verificar el endpoint
HTTPS y ejecutar un lote sintético sin referencias bancarias reales.

Los JSON `*_PROVIDER_CREDENTIALS` son el resolvedor inicial y no son el diseño
operativo para 2,000 organizaciones. El modo regional configura conjuntamente
`PROVIDER_CREDENTIAL_BROKER_URL`, `PROVIDER_CREDENTIAL_BROKER_TOKEN` y
`COBRACLARO_DATA_REGION`; una configuración parcial falla cerrada. El
procedimiento de activación debe ejecutar la prueba de rotación, revocación y
aislamiento de `docs/PROVIDER_CREDENTIAL_BROKER.md`. El runtime nunca registra
URL, token o respuesta cruda del proveedor.

Después del despliegue, la pipeline prepara y verifica la evidencia mediante
`docs/PROVIDER_CREDENTIAL_ATTESTATION.md`. No se promueve una release regional
si faltan banco o tributación, una región, revocación o pruebas negativas. La
atestación preparada se conserva fuera del artefacto público en almacenamiento
inmutable. El pipeline la registra además con
`record:provider-credential-attestation`; para producción debe establecer
conscientemente `PROVIDER_CREDENTIAL_ATTESTATION_ALLOW_PRODUCTION=true`.
`evaluate_production_reliability` bloquea la promoción si esta evidencia no es
saludable.

## Rollback

- Frontend/funciones: volver al artefacto anterior, que debe seguir siendo
  compatible con la expansión.
- Funcionalidad: desactivar el feature flag.
- Base de datos: no revertir destruyendo datos; corregir hacia adelante.
- Incidente de datos: detener escrituras afectadas y seguir
  `docs/OPERATIONS.md`.

Una contracción irreversible exige backup verificado, ventana separada y
aprobación explícita. El objetivo semanal se mide por despliegues exitosos sin
interrupción, no por fusionar cambios.

El gate demuestra compatibilidad, reconstrucción limpia y que el mecanismo
blue/green funciona localmente. Para afirmar “despliegue semanal sin
interrupción” se exige que `evaluate_release_readiness('production', ...)`
esté saludable con evidencia real y fresca en ambas regiones.
