# Arquitectura objetivo 2031

> **Estado**: visión y SLO objetivo a 2031. Sigue vigente como norte de
> evolución; sus valores son metas a demostrar, no estado actual. El documento
> vivo canónico del estado implementado es
> [ARCHITECTURE.md](ARCHITECTURE.md).

## Meta

CobraClaro evolucionará como un SaaS regional multiempresa capaz de operar al
menos 2,000 organizaciones y 10 millones de facturas por año en Perú, Colombia,
Ecuador, Chile y México. El sistema debe crecer sin mezclar reglas financieras
con React, PostgreSQL o un proveedor externo.

## Objetivos medibles

| Propiedad | Objetivo |
|---|---:|
| Disponibilidad mensual | 99.95% |
| Latencia API p95 | menos de 300 ms |
| Fugas de datos entre organizaciones | 0 |
| RTO | menos de 1 hora |
| RPO | menos de 5 minutos |
| Entregas | semanales, sin interrupción |
| Volumen | 10 millones de facturas/año |

Estos valores son SLO, no afirmaciones sobre el estado actual. Deben medirse en
producción con trazas, métricas y pruebas de recuperación.

## Forma del sistema

La arquitectura predeterminada es un monolito modular. Una base transaccional
mantiene consistencia financiera; workers consumen eventos del Outbox para
tareas lentas o externas.

```text
Web / API versionada
        |
        v
Casos de uso + autorización + idempotencia
        |
        v
organizations | clients | credit | invoicing | collections
payments | reconciliation | messaging | subscriptions
        |
        +---- PostgreSQL transaccional
        +---- Outbox ---- workers ---- proveedores externos
        +---- auditoría inmutable
```

`subscriptions` ya es un límite ejecutable: el catálogo y las capacidades son
propios del producto, mientras cualquier pasarela se conecta mediante eventos
idempotentes. La aplicación no conoce identificadores del proveedor y deriva
la suscripción desde la organización autenticada.

Un módulo solo publica contratos y eventos. No accede a tablas internas de otro
módulo desde la UI. Las operaciones monetarias se confirman en una transacción
que también escribe su evento Outbox.

## Reglas que no se negocian

1. El dominio y los casos de uso no importan React, Supabase ni adaptadores.
2. El navegador no decide saldos, permisos ni estados finales de pagos.
3. Toda mutación financiera requiere organización, actor y clave idempotente.
4. Toda tabla operativa incluye `organization_id` y una política RLS probada.
5. Pagos y auditoría se corrigen con eventos compensatorios; no se reescriben.
6. Los proveedores externos viven detrás de puertos reemplazables.
7. Los eventos son versionados y compatibles con consumidores anteriores.
8. Un microservicio solo se extrae con evidencia, propietario y SLO propio.

El primer corte productivo de esta regla es `register_payment`: el RPC de
PostgreSQL bloquea la factura, deduplica el comando y escribe pago, saldo,
auditoría y Outbox en la misma transacción. La tabla `payments` no ofrece una
política de inserción directa al navegador.

## Ruta de evolución

### 2027 — modularidad y fuente autoritativa

- Mantener `WorkspaceApp` como composición; las vistas ya están divididas por
  capacidades y protegidas por una fitness function. El antiguo contenedor
  genérico `AdvancedViews` fue eliminado: operaciones, portal, automatización y
  analítica tienen ahora límites y presupuestos de tamaño independientes.
  Doce pantallas se publican como chunks dinámicos verificables; esto crea una
  frontera de entrega y caché, aunque el release del producto sigue siendo
  atómico.
- Mantener todas las mutaciones detrás de casos de uso locales o RPCs
  transaccionales productivos; esta frontera ya está implementada.
- Activar Supabase/PostgreSQL como fuente autoritativa cuando existen
  credenciales; el piloto local permanece como runtime separado.
- Mantener Supabase Auth, autorización de servidor y pruebas de aislamiento RLS,
  ya integradas en el runtime productivo.
- Cubrir reglas financieras, casos de uso y contratos con pruebas automatizadas.

Condición de salida: ningún componente contiene reglas financieras o escribe
directamente en Supabase.

Estado actual: la condición está cubierta por fitness functions y el runtime
productivo. Antes del piloto productivo aún se debe aplicar el esquema en un
proyecto Supabase, crear usuarios/perfiles autorizados y ejecutar las pruebas
contra ese entorno.

### 2028 — operación asíncrona y recuperable

- Procesar mensajería, importaciones y conciliación con colas y workers.
- Usar Outbox transaccional, reintentos con backoff y consumidores idempotentes.
- Mantener auditoría inmutable con actor, organización y correlación.
- Añadir métricas RED, trazas distribuidas, alertas por SLO y presupuestos de
  error.
- Automatizar backups continuos y ensayar restauraciones trimestrales.

Condición de salida: un proveedor caído no bloquea pagos ni pierde trabajo, y un
simulacro demuestra RTO y RPO.

Estado actual: WhatsApp ya usa una cola reclamable, reintentos con backoff,
idempotencia y logs estructurados. El Outbox distribuye entregas deduplicadas
por consumidor y alimenta métricas horarias agregadas. Faltan desplegar el
programador, conectar alertas a un canal operativo, incorporar consumidores de
integración y obtener evidencia real de restauración. CI ya ejecuta un
simulacro sintético semanal, registra RTO/RPO calculados y valida el esquema
completo. Una evaluación privada exige PITR/failover cifrado y reciente en
`south-america-west` y `north-america` antes de declarar preparación
productiva. El handoff del proveedor ya tiene un contrato content-addressed
ligado a la topología y release: deriva RTO/RPO, exige ambas regiones y registra
también los fallos. Hoy la ejecución y evidencia externas aún no existen.

### 2029 — región como configuración

- Activar paquetes de país con moneda, zona horaria, identidad fiscal,
  impuestos e integraciones.
- Guardar moneda explícita en cada documento financiero.
- Aplicar residencia, retención y eliminación según organización.
- Lanzar capacidades con feature flags globales o por organización.

Condición de salida: habilitar un país no requiere bifurcar el núcleo.

Estado actual: existe un catálogo cerrado para `PEN`, `COP`, `USD`, `CLP` y
`MXN`. La moneda es obligatoria en límites de crédito, facturas, pagos,
promesas, evaluaciones y movimientos bancarios. El dominio calcula en unidades
menores seguras y PostgreSQL conserva hasta cuatro decimales antes de validar
la precisión permitida (dos para PEN/COP/USD/MXN y cero para CLP). Claves
foráneas compuestas impiden enlazar entidades financieras de monedas distintas,
y los RPCs rechazan esa mezcla. La evaluación de crédito productiva vuelve a
calcular saldo, riesgo y decisión en el servidor; no acepta la decisión del
navegador.

El runtime carga país, locale, etiqueta fiscal, moneda, zona horaria, región de
datos y retención como un único contrato. La fecha operativa se calcula en la
zona de cada organización y se pasa explícitamente a las reglas de vencimiento,
riesgo y métricas. PostgreSQL impide combinaciones de país, moneda, zona horaria
y región que no pertenezcan al mismo paquete.

La retención está implementada como un proceso diario idempotente detrás de
`privacy_retention_v1`: anonimiza PII de clientes eliminados, borra contactos,
depura contenido de mensajería y credenciales efímeras, y conserva una
auditoría inmutable por ejecución. La bandera global comienza desactivada para
un despliegue gradual.

Los cinco paquetes seleccionan un gateway tributario versionado. La
sincronización es asíncrona, idempotente y aislada por organización; normaliza
un contrato compartido y escribe primero en staging, sin permitir que un
proveedor modifique el núcleo financiero. La promoción ya es un comando
transaccional separado: exige revisión humana, cliente fiscal coincidente,
moneda compatible y ausencia de duplicados; conserva procedencia, actor,
auditoría e idempotencia. Persiste como trabajo de esta etapa el despliegue
físico separado por región. Cada base ya recibe una identidad regional
inmutable: el RPC rechaza datos preexistentes cruzados, un trigger protege toda
alta o cambio posterior y el runtime web valida la misma frontera. La columna,
identidad y restricciones prueban colocación lógica; la residencia física solo quedará
demostrada con proyectos regionales, routing y evidencia de infraestructura.

El alta de tenants también es ya un caso de uso transaccional del dominio
Organizations. Deriva región, moneda y zona horaria del catálogo, exige un
deployment compatible y crea owner, auditoría, registro idempotente y evento
Outbox atómicamente. El ADR 0055 evita que un router o interfaz compongan
manualmente una organización parcial.

El router ya existe como adaptador Edge independiente: deriva el proyecto por
país, no acepta selectores regionales, aplica transporte acotado y valida la
respuesta del RPC. El ADR 0056 conserva las service role keys en configuración
secreta regional. Falta desplegar los dos proyectos y resolver la invitación
Auth regional mediante una saga operativa real.

La conciliación bancaria también cuenta con frontera reemplazable: conexión y
trabajos asíncronos por organización, contrato canónico, credenciales solo en
el worker, movimientos durables y revisión humana transaccional. El matching
permanece puro y explicable; ningún adaptador crea pagos.

Banco y tributación comparten ahora únicamente un runtime de infraestructura
endurecido: transporte y credenciales inyectables, HTTPS sin redirects, timeout,
cuerpo máximo y errores tipados sin secretos. Sus contratos canónicos y reglas
permanecen separados. Las pruebas incorporan un proveedor alternativo por
composición y el gate Edge impide que los workers vuelvan a depender
directamente de HTTP o secretos. El ADR 0049 registra esta frontera. El JSON de
credenciales sigue siendo un adaptador inicial; a escala objetivo debe
reemplazarse por un secret manager con rotación demostrada.

Ese handoff ya tiene contrato ejecutable: el broker recibe organización,
capacidad y región, devuelve una versión efímera con vencimiento y se consulta
en cada trabajo sin cachear tokens. Una configuración parcial falla cerrada y
una región cruzada se rechaza. Las pruebas demuestran que una rotación llega al
siguiente request del proveedor sin reiniciar el worker. El ADR 0050 define la
decisión; la residencia, revocación y auditoría productivas aún requieren
evidencia real bajo `secretsRegionScoped`.

La evidencia tiene ahora un contrato content-addressed ligado a la release.
Producción debe presentar banco y tributación en ambas regiones, hashes de
versiones distintas, revocación, pruebas negativas entre tenants/regiones y
auditoría redactada. El preparador rechaza secretos, evidencia vencida y URLs
con parámetros. El ADR 0051 documenta el mecanismo; falta que el proveedor
real conserve esas atestaciones de forma inmutable.

La proyección mínima ya se registra en PostgreSQL privado mediante columnas
allowlisted: hashes, controles, tiempos, proveedores y digest, sin payload ni
identificadores de organización. Es idempotente, inmutable, restaurable y solo
accesible por `service_role`. La evaluación de credenciales forma parte del
agregador de preparación productiva; evidencia ausente, regionalmente
incompleta o divergente bloquea la promoción. El ADR 0052 define esta
persistencia.

### 2030 — extracción selectiva

Mensajería, importaciones o conciliación podrán convertirse en servicios si
presentan escalado desproporcionado, ritmos de despliegue incompatibles o
aislamiento operativo necesario. Cada extracción requiere:

- frontera y datos de propiedad claros;
- contrato API/evento versionado;
- observabilidad y runbook propios;
- prueba de carga que justifique el costo;
- plan de reversión.

### 2031 — alta disponibilidad regional

- Despliegue multi-zona y recuperación automatizada.
- API pública versionada con cuotas, claves rotables y portal de desarrolladores.
- Catálogo de eventos y política de compatibilidad publicados.
- Despliegues independientes para capacidades extraídas.
- Analítica agregada que preserve privacidad y nunca mezcle datos identificables
  entre organizaciones.

Estado actual de API: existen `read-api-v1` y `command-api-v1`, contratos
OpenAPI 3.1, JWT/API key para lectura y JWT para comandos, scopes, cuotas
atómicas, rotación/revocación, sobres versionados,
cursores opacos, inventario/contacto operativo, autoservicio administrativo y
gates estructurales/HTTP. El sandbox ya conserva el contrato y la cuota, pero
responde desde un adaptador sintético; una barrera adicional en PostgreSQL
impide usar su credencial contra read models financieros. Aún faltan OAuth
delegado, publicación externa y despliegue regional. La documentación ya es un
artefacto verificable: `/developers/` y su OpenAPI JSON se generan desde el
contrato, no ejecutan scripts y quedan incluidos en el manifiesto y la
procedencia de cada release. El ciclo de vida ya tiene una fuente ejecutable
compartida por runtime y OpenAPI: una deprecación exige documentación HTTPS,
cabeceras RFC 9745/RFC 8594 y al menos 365 días antes del retiro; probes, carga
y despliegues blue/green verifican el estado anunciado.

El cliente oficial se distribuye además como SDK ESM sin dependencias runtime.
Inyecta token y transporte, descarta campos no declarados y obliga a que la
aplicación sea propietaria de la clave idempotente. El kernel móvil añade ahora
una frontera explícita de login/logout: región fija, partición opaca, aborto de
flush y cambio de cuenta sin exposición cruzada. Esto permite reutilizar la
misma frontera desde web, PWA o una aplicación nativa sin acoplarla a React,
Supabase Auth o almacenamiento del dispositivo. Aún faltan el shell nativo y
los adaptadores cifrados Keychain/Keystore.

Estado actual de entrega modular: las capacidades de interfaz producen
artefactos separados y CI impide que regresen al bundle inicial. Esto no
equivale todavía a desplegarlas independientemente: esa facultad se reserva a
capacidades extraídas con contrato, propietario, observabilidad, rollback y
SLO propios. La topología content-addressed de ADR 0042 identifica ahora 13
Edge Functions realmente independientes, mantiene web/base como unidades
atómicas y exige un único equipo y dominio propietario para cada función y
evento. Un error boundary por capacidad ya evita que un fallo de descarga
o render desmonte todo el workspace. Un gateway reemplazable entrega la señal
a una Edge Function que revalida JWT y registra solo capacidad, release y
región; aún faltan el sink y las alertas productivas.
La ingesta del navegador combina una barrera local y una cuota PostgreSQL
atómica por identidad autenticada. Cincuenta conexiones concurrentes forman
parte del gate y deben compartir exactamente 20 aceptaciones, evitando que el
escalado horizontal multiplique el límite.

Cada build frontend produce además un inventario SHA-256 reproducible de todos
sus artefactos y un digest para evidencia CI. El gate rechaza chunks ausentes,
extras o alterados, preservando un release atómico aunque la descarga sea
modular. Una pestaña obsoleta puede adoptar el HTML vigente mediante una
recuperación acotada de `vite:preloadError`: solo permite una recarga por
release y sesión, y entrega una falla persistente al límite de capacidad sin
crear ciclos infinitos.
El workflow de `main` ya solicita una identidad OIDC efímera y atestigua el
manifiesto con procedencia SLSA mediante `actions/attest@v4`; esta capacidad
solo queda demostrada cuando el workflow se ejecute exitosamente en un plan de
GitHub compatible y el orquestador verifique la atestación antes de promover.
El mismo workflow genera CycloneDX 1.5 desde el lockfile omitiendo
dependencias de desarrollo, lo incorpora al inventario SHA-256 y publica una
atestación SBOM separada. Esto permite relacionar una vulnerabilidad runtime
con una release exacta sin confundirla con la toolchain.
Una política adicional limita el runtime a licencias aprobadas, exige SHA-512
y genera avisos legales por componente. El límite de 100 dependencias obliga a
una revisión arquitectónica antes de aumentar materialmente la superficie de
suministro.
El modo offline también tiene una frontera verificable: solo shell y assets
públicos del mismo origen entran al service worker. Las respuestas de API,
funciones, mutaciones y orígenes regionales se omiten completamente.

Estado actual de SLO: existe un contrato de telemetría agregada sin selector de
organización ni PII, ingesta autenticada e idempotente, almacenamiento privado
inmutable, retención de 400 días y evaluación de cobertura PE/CO/EC/CL/MX,
frescura, disponibilidad, p95, presupuesto de error y burn rate. CI prueba
permisos y restauración de esta evidencia. Existe además un colector que valida
contrato y privacidad, y una matriz programada para runners externos en PE, CO,
EC, CL y MX. Todavía no es prueba de cumplimiento: faltan aprovisionar y
habilitar esos runners, conectar alertas, acumular una ventana productiva de 30
días y operar infraestructura multi-zona.

El evaluador ya no infiere 30 días a partir de una muestra reciente: calcula
intervalos únicos de 15 minutos y exige 99% de cobertura en cada una de las 40
series. `evaluate_production_reliability` combina SLO de 1 h, 6 h y 30 d con DR
y releases regionales, topología multi-zona, credenciales de proveedores,
identidad de colocación y aislamiento multiempresa, conservando
`insufficient_evidence` hasta que todos estén demostrados.

La infraestructura multi-zona cuenta además con una atestación separada: dos
zonas de API y base de datos por región, balanceo, HA, PITR, cifrado, red
privada, secretos regionales y residencia. Ambas regiones deben presentar el
mismo digest de topología. Ese digest liga ahora el contrato versionado, la
release y su manifiesto content-addressed; el preparador rechaza observaciones
incompletas, caducadas o con campos sensibles. La implementación física
permanece pendiente hasta que el proveedor real genere esas atestaciones; CI
valida el handoff pero no presenta infraestructura sintética como producción.

El aislamiento multiempresa cuenta con un contrato productivo independiente.
Una misma evaluación debe probar todas las tablas RLS, al menos ocho RPC,
dos organizaciones adversarias, el rechazo del selector de tenant en la API y
la revisión de accesos privilegiados. Ambas regiones deben reportar el mismo
digest de políticas y cero lecturas, escrituras o mutaciones financieras
cruzadas. Ya existe un arnés HTTP bidireccional y un workflow semanal para dos
runners regionales, protegido por organizaciones canario, autorización
explícita y una huella calculada desde PostgreSQL. CI valida el esquema, el
contrato y el arnés, pero no fabrica cumplimiento productivo: faltan
aprovisionar canarios/runners, habilitar el workflow y conservar sus artefactos
reales.

Estado actual de recuperación: existe evidencia DR agregada, privada,
inmutable e idempotente, con RTO/RPO derivados de timestamps, retención de siete
años y evaluación de los simulacros más recientes en ambas regiones. El
restaurador de CI registra evidencia `logical_dump` y no permite presentarla
como producción. El ADR 0053 añade preparación y verificación de una atestación
común para ambas regiones, ligada al contrato de infraestructura y al
manifiesto exacto. Faltan habilitar PITR continuo, backups cifrados
interproyecto, ejecutar failover regional con volumen equivalente y obtener dos
resultados productivos vigentes.

Estado actual de releases: la cadena SQL es inmutable y expand–contract; OpenAPI
y eventos tienen líneas base de compatibilidad. CI ejecuta una transición
blue/green real bajo tráfico continuo, comprueba candidata y rollback, y
registra disponibilidad, p95 e interrupción en evidencia privada inmutable.
La evaluación productiva exige la misma release durante al menos 15 minutos y
1,000 solicitudes en ambas regiones dentro de ocho días. Aún falta conectar
este contrato al orquestador productivo y acumular releases regionales reales;
la simulación de CI no se presenta como cumplimiento productivo.

Estado actual de analítica regional: existe un read model mensual privado,
inmutable e idempotente que separa país/moneda, exige 20 organizaciones,
suprime cohortes dominadas y redondea conteos, importes y tasas. Un worker
dedicado publica únicamente meses cerrados. CI demuestra supresión,
anti-diferencia, precisión monetaria, permisos y restauración. Esta primera
política es para operación interna; una publicación externa aún requeriría
privacidad diferencial y una evaluación formal de impacto.

## Clientes móviles y operación offline

El SDK oficial mantiene separados transporte, sesión y persistencia. La cola
offline conserva la identidad idempotente de cada mutación, reconstruye
payloads mediante allowlists y se particiona con una clave opaca por sesión.
Esto impide que un dispositivo compartido ejecute comandos pendientes bajo una
identidad posterior. Autenticación y MFA pausan la sincronización; los rechazos
financieros definitivos permanecen visibles para revisión.

El repositorio aporta un contrato con inserción compare-and-set y exclusión de
`flush` por partición, además de una implementación solo en memoria para
pruebas. Una aplicación móvil productiva aún debe conectar un adaptador cifrado
y atómico sobre Keychain/Keystore, implementar lease renovable con fencing y
demostrar bloqueo de partición durante logout. El ADR 0047 documenta esta
frontera. El ADR 0048 añade un kit público separado del bundle productivo para
certificar siete propiedades conductuales con dos handles reales de cada
plataforma; el cifrado físico y la resistencia a cierre forzado conservan su
propia evidencia nativa.

## Fitness functions

La arquitectura se valida continuamente:

- `src/architecture.test.ts` impide dependencias de UI/infraestructura dentro
  del dominio, evita Supabase en pantallas y mantiene separados los modelos
  financieros de los tipos de navegación.
- Las pruebas de casos de uso verifican idempotencia y eventos versionados.
- Las pruebas monetarias verifican unidades menores, redondeo por moneda y
  rechazo de mezclas; PostgreSQL prueba además CLP sin fracciones y decisiones
  de crédito calculadas por el servidor.
- El módulo de identidad ofrece enrolamiento y elevación TOTP, mientras
  PostgreSQL exige `aal2` a `owner/admin` en mutaciones sensibles. El gate
  `test:administrator-mfa` prueba que React no constituye la frontera de
  seguridad.
- CI ejecuta `npm run lint`, `npm test`, `npm run build` y
  `npm run test:feature-chunks`; el último exige 12 entrypoints dinámicos y
  aplica presupuestos al núcleo y a cada capacidad.
- `npm run build:edge` empaqueta las 13 funciones, conserva dos adaptadores de
  mensajería, dos bancarios y cinco tributarios, y falla si los workers de
  sincronización importan transporte, autorización o secretos. También exige
  el resolvedor configurable, las tres variables indivisibles del broker y la
  consulta por organización en cada trabajo.
  También bloquea cualquier selector de región, moneda o zona horaria en el
  router de provisioning.
- `npm run test:provider-credential-contract` verifica la atestación regional,
  rotaciones de ambas capacidades, vigencia, controles negativos, privacidad y
  resistencia a alteraciones. El contrato exacto viaja dentro de la release.
- `npm run test:provider-credential-evidence` demuestra idempotencia,
  conflictos, dos regiones, clasificación de brecha, privacidad, permisos,
  inmutabilidad y retención. El simulacro de restore conserva fila, funciones y
  trigger.
- `npm run test:sdk` verifica la cola offline, reintentos con la misma identidad,
  pausas por sesión/MFA, rechazos terminales, carreras de inserción, exclusión
  entre procesos y aislamiento entre particiones. El gate del artefacto exige
  declaraciones completas, ejecuta el kit contra adaptadores correctos y
  defectuosos, y conserva el bundle productivo sin almacenamiento, React ni
  Supabase.
- `npm run test:module-boundaries` analiza imports estáticos y dinámicos,
  prohíbe inversiones de capa, dependencias laterales entre módulos y ciclos.
  Las únicas aristas transversales de interfaz quedan declaradas en
  `config/architecture-boundaries.json`.
- `supabase/tests/rls_isolation.sql` intenta lecturas, escrituras y pagos cruzados
  con dos organizaciones, verifica el resumen financiero aislado y la
  idempotencia transaccional. También falla si cualquier tabla pública con
  `organization_id` queda sin RLS.
- `supabase/tests/tenant_isolation_readiness.sql` prueba cobertura regional,
  digest único, privacidad, inmutabilidad, idempotencia, retención y
  clasificación de cualquier fuga como `breached`.
- `npm run test:performance` genera organizaciones y facturas sintéticas, mide
  las rutas comunes repetidamente y falla si su p95 de PostgreSQL supera 300 ms.
- `npm run test:target-scale` demostró el volumen anual completo: 2,000
  organizaciones —400 por país—, 50,000 clientes, 10 millones de facturas, 2
  millones de pagos, un millón de promesas y S/1,059.2 millones en documentos
  PEN. La base ocupó 9.95 GB decimales; el peor p95 SQL fue 3.864 ms.
- CI ejecuta un perfil rápido y el calendario semanal dos perfiles de 100,000
  facturas: uno distribuido entre 200 organizaciones y otro concentrado en una.
  El perfil local de 100,000 facturas obtuvo p95 de 0.685 ms para el resumen,
  0.220 ms para la ventana abierta, 0.047 ms para pagos recientes, 1.173 ms
  para la página autoritativa y 0.899 ms para búsqueda textual. Es evidencia de
  regresión frecuente; el perfil objetivo completo se conserva como gate
  manual por su costo.
- Un perfil sesgado adicional colocó las 100,000 facturas en una sola
  organización. Después de eliminar el conteo total lineal, obtuvo p95 de
  0.868 ms para página, 6.117 ms para búsqueda y 39.659 ms para el resumen
  financiero completo. Este escenario protege contra promedios multiempresa
  que oculten un cliente extraordinariamente grande.
- El perfil sesgado de directorio usa además 10,000 clientes. Obtuvo p95 de
  0.593 ms para página, 0.711 ms para búsqueda y 24.885 ms para el resumen
  global de riesgo. La evaluación de crédito devuelve la decisión autoritativa
  del servidor, no la calculada sobre la ventana del navegador.
- La restauración sintética, duplicados y pérdida/reintento de workers también
  permanecen como gates; la evidencia productiva sigue siendo obligatoria.
- `supabase/tests/regional_analytics_privacy.sql` demuestra cohortes mínimas,
  supresión por dominancia, redondeo PEN/CLP, no recalculabilidad, contrato sin
  identificadores, permisos privados, inmutabilidad y retención.
- `supabase/tests/dr_readiness.sql` demuestra cálculo, idempotencia,
  privacidad, inmutabilidad, cobertura regional, precedencia del simulacro más
  reciente y retención; no reemplaza un ejercicio PITR real.
- `supabase/tests/slo_observability.sql` verifica cinco países, frescura,
  idempotencia, inmutabilidad, privacidad, brecha y retención. El contrato Edge
  rechaza campos no declarados y el simulacro demuestra que mediciones,
  permisos y evaluación sobreviven al backup.
- El gate HTTP mezcla seis recursos y exige cero errores, p95 ≤ 300 ms y
  p99 ≤ 600 ms. Con 10,000 clientes/100,000 facturas y 40 concurrentes obtuvo
  p95 230.50 ms y p99 259.17 ms; un ensayo histórico con 80 concurrentes
  alcanzó 305.58 ms y queda documentado como límite local de capacidad.
- Sobre la distribución objetivo de 10 millones, con 5,000 facturas en el
  tenant autenticado, 800 solicitudes API key a concurrencia 40 obtuvieron cero
  errores, p95 66.68 ms, p99 77.70 ms y cuota concurrente exacta 10/10. El
  perfil sesgado continúa siendo complementario: un tenant grande puede ser más
  exigente que el volumen global distribuido.

## Umbrales para reconsiderar la arquitectura

No se extrae un servicio por cantidad de código. Se abre una decisión de
arquitectura cuando una capacidad consume más de 30% de los recursos, necesita
escalar de manera independiente durante tres meses, incumple un SLO por
interferencia del monolito o requiere un aislamiento regulatorio demostrable.

Tampoco se particiona por alcanzar una cifra redonda. El ADR 0015 exige planes
y telemetría si p95 supera 300 ms dos veces, autovacuum/backup amenaza SLO/RTO,
el conjunto supera 50 millones con I/O demostrado o un tenant supera un millón
de facturas activas.
