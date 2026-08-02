# Operación y recuperación

## SLO

| Señal | Objetivo | Ventana |
|---|---:|---:|
| Disponibilidad de API | 99.95% | 30 días |
| Latencia de solicitudes comunes p95 | < 300 ms | 15 minutos |
| Antigüedad máxima normal de mensajes en cola | < 5 minutos | 15 minutos |
| Recuperación ante desastre (RTO) | < 1 hora | por simulacro |
| Pérdida máxima de datos (RPO) | < 5 minutos | por simulacro |
| Exposición cruzada entre organizaciones | 0 | permanente |

Los valores se consideran demostrados únicamente cuando existe telemetría
productiva y evidencia de simulacro; que el código los declare no prueba el SLO.

## Evidencia regional y presupuesto de error

Las sondas externas agregan ventanas sin PII para Perú, Colombia, Ecuador,
Chile y México y las entregan a `ingest-slo-window`. La tabla privada conserva
conteos y percentiles inmutables; `evaluate_api_slo` exige los cinco países,
los cuatro recursos, JWT/API key y datos de menos de dos horas para cada una de
las 40 series. También calcula disponibilidad, peor p95, presupuesto restante y
burn rate.

Disponibilidad excluye únicamente 5xx y timeout. Los rechazos 4xx, incluidos
401/403/429, se miden por separado: no son una caída del servidor, pero una
subida de 429 sí activa una alerta de capacidad. La evaluación de 30 días
gobierna el SLO; las de 1 y 6 horas permiten detectar consumo acelerado.

El contrato de ingestión, los umbrales, el flujo y el runbook completo están en
`docs/OBSERVABILITY.md`. Hasta desplegar sondas independientes en los cinco
países y conectar alertas, el resultado local es infraestructura de medición,
no evidencia de cumplimiento productivo.

## Presupuesto de rendimiento

El workspace separa el resumen exacto de su ventana operativa. La respuesta
inicial consulta como máximo 500 facturas abiertas, 100 pagadas recientes, 200
pagos, 200 promesas y 100 evaluaciones. `portfolio_summary()` agrega la cartera
completa dentro de PostgreSQL y usa la zona horaria de la organización.
La vista de cartera solicita páginas de 50 filas por cursor; búsqueda y estado
se ejecutan en el RPC `search_invoice_page`, no sobre la memoria del navegador.

`npm run test:performance` debe ejecutarse únicamente en una base desechable
con el esquema recién aplicado. El perfil de CI contiene 10,000 facturas y el
semanal 100,000. El volumen anual completo se ejecuta con:

```bash
DATABASE_URL=postgresql://.../cobraclaro_scale_10m \
BENCHMARK_ITERATIONS=50 \
npm run test:target-scale
```

Ese perfil crea 10 millones de facturas, dos millones de pagos y un millón de
promesas, distribuye exactamente 400 organizaciones en cada país y exige al
menos S/1,000 millones únicamente en documentos PEN. También comprueba que RLS
solo muestre las 5,000 facturas del tenant autenticado. Requiere un runner con
al menos 20 GB libres y una ventana larga. No debe ejecutarse contra una base
compartida o productiva; el script rechaza cualquier nombre que no comience con
`cobraclaro_scale_`.

La ejecución objetivo del 27 de julio de 2026 produjo 2,000 organizaciones,
50,000 clientes, 10 millones de facturas, 2 millones de pagos, un millón de
promesas y S/1,059.2 millones PEN. La base ocupó 9.95 GB decimales (9.27 GiB)
y `invoices` 8.44 GB decimales. El peor p95 SQL fue 3.864 ms. La carga HTTP
posterior, con 800
solicitudes y concurrencia 40, obtuvo cero errores, 955.16 solicitudes/segundo,
p95 66.68 ms y p99 77.70 ms. La generación fue I/O-bound y tardó más de una
hora efectiva; no representa latencia online ni throughput anual.

El gate registra promedio, p95 y máximo de resumen, ventana abierta, pagos
recientes, página y búsqueda textual. También abre dos páginas consecutivas y
falla si el cursor repite una factura. Solo mide PostgreSQL en conexión local.
Para afirmar el SLO de API faltan pruebas extremo a extremo desde las regiones
objetivo, concurrencia, telemetría de red y renderizado. Si el resumen o la
búsqueda superan el presupuesto con el volumen objetivo, primero se captura
`EXPLAIN (ANALYZE, BUFFERS)`; una proyección asíncrona se evalúa únicamente
después de confirmar que índices y particionado no bastan.

La política y los umbrales de particionado están en
`docs/ADRS/0015-target-scale-before-partitioning.md`. El gate completo se
ejecuta manualmente en `.github/workflows/target-scale.yml` sobre un runner
dedicado; los perfiles rápidos permanecen en cada entrega.

Además del perfil distribuido, CI ejecuta semanalmente un perfil sesgado
(`SCALE_ORGANIZATIONS=1`, `CLIENTS_PER_ORGANIZATION=10000`,
`INVOICES_PER_ORGANIZATION=100000`). La referencia local actual es p95
0.593 ms para página de clientes, 0.711 ms para su búsqueda, 24.885 ms para
resumen global de riesgo y 39.659 ms para cartera. Este resultado sigue siendo
solo tiempo de PostgreSQL sin concurrencia ni red.

El workspace solicita como máximo 100 clientes base y suma los referenciados
por sus ventanas operativas. El directorio usa páginas de 24 y el selector de
nueva factura ejecuta búsqueda con 300 ms de debounce. Si una referencia
necesaria no aparece, se inspecciona `workspace_client_window`; no se vuelve a
habilitar una lectura completa como mitigación.

## Gate HTTP de lectura

`npm run test:http-performance` solo acepta bases desechables cuyo nombre
comience con `cobraclaro_scale_`. Levanta un servidor local temporal con pool,
sesión RLS y timeout, espera su healthcheck y ejecuta tráfico concurrente sobre:

- cartera y resumen de riesgo;
- página y búsqueda de facturas;
- página y búsqueda de clientes.

Perfil normal:

```bash
DATABASE_URL=postgresql://.../cobraclaro_scale_smoke \
HTTP_REQUESTS=600 \
HTTP_CONCURRENCY=20 \
npm run test:http-performance
```

Perfil semanal sesgado:

```bash
DATABASE_URL=postgresql://.../cobraclaro_scale_skew \
HTTP_REQUESTS=800 \
HTTP_CONCURRENCY=40 \
API_POOL_SIZE=20 \
npm run test:http-performance
```

La referencia sesgada local registró cero errores, 402.11 solicitudes/segundo,
p95 203.58 ms y p99 232.63 ms. A concurrencia 80, p95 subió a 305.58 ms. Una
alerta sostenida cerca de ese punto exige revisar espera del pool, conexiones
de PostgreSQL, consultas agregadas y escalado horizontal; no se aumenta el pool
sin comprobar el presupuesto global de conexiones.

Con autenticación por API key, contador distribuido y dos fases internas, el
mismo perfil sesgado (800 solicitudes, concurrencia 40) registró cero errores,
352.93 solicitudes/segundo, p95 230.50 ms y p99 259.17 ms. El gate también
prueba una cuota de 10 con 20 solicitudes simultáneas y exige 10 éxitos/10
respuestas `429`; cualquier otra distribución falla CI.

El harness no prueba JWT real, TLS, cold starts ni red. En producción deben
medirse por recurso `request_count`, errores, p50/p95/p99, duración de base,
espera por pool y región de origen sin registrar texto buscado, saldos o PII.

## Worker de mensajería

`send-whatsapp` autentica al usuario y llama a `enqueue_whatsapp_message`. No
contacta a Meta durante la solicitud. `process-messages` se ejecuta por un
programador interno y:

1. autentica la invocación mediante su secreto propio
   `WORKER_SECRET_PROCESS_MESSAGES`;
2. reclama hasta 100 registros usando `FOR UPDATE SKIP LOCKED`;
3. vuelve a comprobar consentimiento y conexión de la organización;
4. delega la plantilla al adaptador configurado (`meta-whatsapp-v1` o
   `http-template-v1`);
5. registra `sent` únicamente después de la confirmación;
6. ante error, libera el bloqueo y programa backoff exponencial;
7. deja de reclamar el mensaje después de seis intentos para revisión humana.

La invocación programada recomendada es cada minuto. El secreto se mantiene en
Edge Function Secrets, nunca en variables `VITE_*`.

`MESSAGE_PROVIDER_CREDENTIALS` es un JSON secreto indexado por
`organization_id`. Cada entrada declara `providerKey`, `token` y, para el
adaptador HTTP, `baseUrl` HTTPS. La conexión pública conserva solamente
`provider_key` y `provider_account_id`. Durante la transición,
`META_WHATSAPP_TOKEN` continúa admitido por el adaptador de Meta, pero el worker
no conoce ese secreto, su URL ni el formato de respuesta. La puerta
`build:edge` falla si el acoplamiento regresa al worker.

## Worker de automatización de cobranza

`process-collection-automation` se programa una vez al día, después de la
medianoche de las regiones atendidas. Autentica con
`WORKER_SECRET_PROCESS_COLLECTION_AUTOMATION` y
llama a `run_collection_automation` usando service role. La función:

1. procesa un lote acotado de organizaciones y reglas activas;
2. evita duplicados por regla, factura y fecha programada;
3. omite facturas canceladas, pagadas o con disputa activa;
4. crea tareas para correo, revisión humana o canales sin consentimiento;
5. encola WhatsApp solo con opt-in, conexión y plantilla;
6. respeta la ventana silenciosa configurada por la organización;
7. registra resultado y correlación sin incluir PII.

Si el cron falla, se puede repetir la misma fecha: las restricciones de
unicidad impiden materializar dos veces la misma acción.

La ejecución usa un advisory lock transaccional para impedir solapamientos,
intercala candidatos por organización antes de aplicar el límite global y
registra cada resultado en `automation_runs`. `alreadyRunning: true` es un
descarte sano. El programador debe invocar la Edge Function; la RPC permanece
revocada para usuarios autenticados.

## Dispatcher Outbox

`process-outbox` se ejecuta cada minuto y realiza dos operaciones separadas:

1. `fanout_outbox_events` crea una entrega única por evento y consumidor;
2. `project_operational_metrics` consume su propia entrega y actualiza conteos
   horarios sin almacenar payloads ni datos personales.

`published_at` significa que el evento fue distribuido a todos los consumidores
activos, no que todos terminaron. Cada consumidor conserva estado, intentos,
backoff, error y `delivered_at` en `outbox_deliveries`.

Los consumidores futuros usan:

- `claim_outbox_deliveries` para reclamar trabajo con bloqueo exclusivo;
- `complete_outbox_delivery` para confirmar o reprogramar;
- `max_attempts` de `outbox_consumers` como límite operativo.

Agregar un consumidor no modifica los casos de uso ni los productores. Su
nombre y tipos de evento se registran primero; después se despliega su worker.

## Worker de retención

`process-retention` se programa una vez al día, se autentica con
`WORKER_SECRET_PROCESS_RETENTION`, llama a `apply_retention_policies` y elimina los
contadores de API mayores a dos horas mediante `purge_api_request_buckets`.
También elimina evidencia SLO mayor a 400 días mediante
`purge_api_slo_windows` y evidencia de simulacros DR mayor a siete años mediante
`purge_dr_drill_evidence`, además de evidencia de releases, topología,
aislamiento, credenciales de proveedores y analítica regional al cumplir siete
años. La retención
organizacional solo procesa organizaciones donde
`privacy_retention_v1` esté activa y:

1. toma un advisory lock por organización;
2. crea como máximo una ejecución por fecha y versión de política;
3. calcula el corte usando `retention_days`;
4. elimina contactos de clientes previamente marcados como eliminados;
5. anonimiza sus campos personales sin destruir facturas ni pagos;
6. depura contenido y referencias de mensajería vencida;
7. elimina enlaces de pago e idempotencia efímera vencidos;
8. registra contadores en `retention_runs` y una auditoría inmutable.

La bandera global comienza en `false`. Se activa primero para organizaciones
piloto después de validar su obligación contractual y regulatoria. Nunca se
reduce `retention_days` ni se activa globalmente sin revisión de privacidad.

## Worker de analítica regional

`process-regional-analytics` se programa mensualmente a partir del día ocho,
usa `WORKER_SECRET_PROCESS_REGIONAL_ANALYTICS` y publica el mes anterior mediante
`refresh_regional_portfolio_analytics`. Repetir el job es seguro: la primera
publicación cerrada es inmutable y las siguientes devuelven `duplicate=true`.
Una cohorte suprimida no se fuerza ni se combina manualmente con otro país.

## Runbook: retención

1. Consultar la última fila de `retention_runs` de la organización.
2. Confirmar bandera, `retention_days`, país y región antes de reintentar.
3. Si una ejecución del día ya existe, no borrarla para forzar repetición;
   investigar sus contadores y auditoría.
4. Ante datos inesperados, desactivar la bandera específica y preservar
   evidencia; no restaurar PII desde logs.
5. Corregir hacia adelante y probar con datos sintéticos en una organización
   aislada antes de reactivar.

## Runbook: credenciales de integradores

Las API keys se registran en un inventario por `key_prefix`, nombre, scopes,
expiración, `last_used_at` y contacto responsable externo. El secreto completo
solo aparece en la respuesta de creación o rotación y nunca debe copiarse a
tickets, chat, logs ni variables `VITE_*`.

Ante sospecha de compromiso:

1. revocar la credencial inmediatamente con `revoke_api_client`;
2. conservar `api_client_id`, prefijo, auditoría, IP/región y request IDs, sin
   copiar el secreto;
3. buscar respuestas `401`, `403`, `429`, cambios de volumen y recursos usados;
4. crear una credencial nueva con scopes mínimos solo después de corregir la
   causa;
5. entregar el secreto por un canal seguro y verificar que el integrador
   eliminó el anterior;
6. confirmar que la clave revocada responde `401`.

Una rotación planificada usa `rotate_api_client`; el secreto anterior queda
inválido en la misma transacción. La rotación no reinicia la cuota. Las claves
deben rotarse antes de su expiración máxima de 366 días.

Alertar por organización/cliente API ante p95 sostenido mayor a 300 ms, más de
1% de respuestas 5xx, agotamiento repetido de cuota o uso después de una
ventana esperada de inactividad. Las métricas llevan recurso, estado,
`api_client_id`, duración y región; nunca búsqueda, saldos, clave ni PII.

## Worker tributario

`process-tax-sync` se ejecuta cada minuto y usa el contrato de
`docs/TAX_PROVIDER_CONTRACT.md`:

1. reclama trabajos con lease exclusivo y `SKIP LOCKED`;
2. resuelve credenciales por organización desde secretos;
3. exige endpoint HTTPS y tiempo máximo de 30 segundos;
4. normaliza moneda, precisión, fechas y tamaño del lote;
5. confirma documentos en staging y emite auditoría/Outbox;
6. ante fallo registra un error acotado y programa backoff;
7. deja de reclamar después de seis intentos.

Los logs incluyen organización, trabajo, adaptador y cantidad, pero nunca token,
identificador fiscal, número de documento ni respuesta cruda.

## Runbook: sincronización tributaria

1. Comprobar `tax_sync_jobs.status`, intentos, lease y `last_error`.
2. Confirmar `tax_sync_v1`, conexión activa y coincidencia del `provider_key`.
3. Validar presencia del secreto sin imprimir `TAX_PROVIDER_CREDENTIALS`.
4. Revisar disponibilidad del gateway canónico y su certificado HTTPS.
5. No insertar staging manualmente ni importar documentos parcialmente.
6. Tras corregir el gateway, respetar `available_at`; no reducir intentos.
7. Verificar auditoría, evento completado y conteo de staging.

## Runbook: revisión tributaria

1. Abrir Operaciones y actualizar la bandeja; solo se consultan los 100
   pendientes más recientes bajo RLS.
2. Importar únicamente cuando la evaluación muestre cliente fiscal coincidente,
   moneda correcta y número disponible.
3. Si falta el cliente, corregir su identificador fiscal y volver a actualizar;
   no editar staging manualmente.
4. Si el número ya existe, comprobar la factura autoritativa y rechazar con un
   motivo que permita auditoría.
5. Ante respuesta incierta del navegador, repetir la misma clave idempotente;
   nunca insertar una factura manual para “compensar”.
6. Verificar `imported_invoice_id`, procedencia de factura, evento
   `invoice.created.v1` y auditoría antes de cerrar un incidente.
7. Un rechazo incorrecto no se reescribe: se corrige hacia adelante mediante
   un flujo administrativo futuro con evidencia.

## Logs y correlación

Las funciones nuevas escriben JSON con `timestamp`, `level`, `event`,
`requestId`, `workerId`, `organizationId` y el identificador del mensaje. No se
registran teléfonos, tokens, cuerpos de mensajes ni saldos completos.

Alertas mínimas:

- `message_worker.claim_failed` una vez;
- más de 1% de `retry_scheduled` durante 15 minutos;
- algún mensaje con seis intentos;
- antigüedad p95 de la cola mayor a cinco minutos;
- Outbox pendiente por más de cinco minutos;
- alguna entrega Outbox fallida o agotada;

## Worker bancario

`process-bank-sync` se ejecuta cada minuto y usa
`docs/BANK_PROVIDER_CONTRACT.md`:

1. reclama trabajos con lease exclusivo y `SKIP LOCKED`;
2. resuelve credenciales por organización desde secretos;
3. exige HTTPS y tiempo máximo de 30 segundos;
4. normaliza dirección, moneda, precisión, fecha y tamaño;
5. confirma movimientos canónicos sin crear pagos;
6. registra fallos acotados con backoff y máximo de seis intentos.

Los logs incluyen organización, trabajo, proveedor y cantidad; nunca token,
referencia bancaria, número de factura ni respuesta cruda.

## Worker de importaciones grandes

`process-portfolio-imports` se ejecuta cada minuto, autenticado con
`WORKER_SECRET_PROCESS_PORTFOLIO_IMPORTS`. Reclama hasta veinte trabajos con `SKIP LOCKED`, lease
de cinco minutos y fencing por `worker_id`. Cada lote de 250 a 10 000 facturas
se valida y escribe en una transacción; al terminar elimina el payload de la
cola, conserva contadores y publica `invoices.imported.v1`.

Ante un trabajo `processing` con lease vencido, el siguiente worker puede
reclamarlo hasta cinco intentos. Revisar `last_error`, no editar el payload ni
insertar facturas manualmente. Una corrección debe volver a importarse con una
nueva clave idempotente.

## Runbook: conciliación bancaria

1. Comprobar `bank_sync_jobs`, lease, intentos y `last_error`.
2. Confirmar `bank_sync_v1`, conexión activa, proveedor y secreto sin
   imprimir `BANK_PROVIDER_CREDENTIALS`.
3. Actualizar la bandeja y revisar explicación, dirección, moneda e importe.
4. No confirmar un excedente: debe permanecer pendiente o ignorarse con motivo
   después de investigarlo.
5. Ante respuesta incierta, repetir la misma clave idempotente; no crear un
   pago manual compensatorio.
6. Verificar `reconciled_payment_id`, saldo, promesa, auditorías y eventos
   `payment.registered.v1` y `bank-movement.reconciled.v1`.
7. Un estado terminal no se edita; las correcciones futuras usarán
   contrapartidas y reapertura administrativa auditada.
- algún `retention_worker.failed` o una organización habilitada sin ejecución
  diaria completada;
- tasa de errores API superior a 1% durante cinco minutos;
- consumo del 25%, 50%, 75% y 100% del presupuesto de error mensual.

## Runbook: cola detenida

1. Confirmar que el programador invoca `process-messages`.
2. Verificar presencia de secretos sin imprimir sus valores.
3. Consultar cantidad, antigüedad e intentos de mensajes pendientes.
4. Revisar estado de Meta y de `whatsapp_connections`.
5. Corregir la causa; no modificar `attempts` ni marcar `sent` manualmente.
6. Para reintentar agotados, registrar aprobación operativa y mover
   `available_at`; conservar `last_error`.
7. Confirmar descenso de cola y cerrar el incidente con su correlación.

## Runbook: Outbox detenido

1. Consultar `operational_health()` mediante service role.
2. Diferenciar eventos sin distribuir de entregas de consumidor fallidas.
3. Confirmar ejecución de `process-outbox` y buscar
   `outbox_worker.failed` por `requestId`.
4. Si falta un consumidor, registrarlo antes de reintentar; no marcar
   `published_at` manualmente.
5. Corregir el consumidor y respetar `available_at`/`max_attempts`.
6. Confirmar que el conteo horario coincide con las entregas completadas.

## Backups y restauración

Producción debe usar recuperación a un punto en el tiempo con una ventana que
permita RPO inferior a cinco minutos. Además:

- exportación cifrada diaria en una cuenta/proyecto separado;
- prueba automática de que el backup puede abrirse;
- restauración trimestral en un proyecto aislado;
- rotación y acceso con mínimo privilegio;
- evidencia del tiempo desde declaración hasta servicio validado.

Simulacro trimestral:

1. declarar hora objetivo y responsable;
2. crear un entorno aislado, nunca sobrescribir producción;
3. restaurar al punto anterior al incidente simulado;
4. ejecutar conteos, integridad, RLS y `npm run test:db`;
5. comprobar login, lectura y un pago idempotente sintético;
6. medir RPO y RTO reales;
7. destruir credenciales temporales y registrar acciones correctivas.

Si RTO supera una hora o RPO cinco minutos, el hito 2031 no está cumplido aunque
la aplicación funcione normalmente.

## Evaluación auditable de recuperación

Cada simulacro registra su resultado mediante `record_dr_drill_evidence`. RTO y
RPO se calculan a partir de los instantes declarados; no se aceptan como números
manuales. La evidencia es privada, inmutable, carece de PII y conserva
únicamente región, modo, verificaciones, conteos agregados y un enlace a la
ejecución externa.

La ingesta productiva no se construye invocando el RPC con valores copiados.
El proveedor debe generar el artefacto descrito en `docs/DR_ATTESTATION.md`.
Este liga ambas regiones a una sola topología y release, deriva RTO/RPO y
registra también un resultado fallido para que la evidencia más reciente abra
la brecha correspondiente.

La revisión trimestral ejecuta:

```sql
select public.evaluate_dr_readiness(
  'production',
  clock_timestamp(),
  interval '100 days'
);
```

El estado solo puede ser `healthy` con evidencia reciente y aprobada en
`south-america-west` y `north-america`. Para producción se exige PITR o failover
regional, backup cifrado, dataset no vacío y verificaciones de integridad,
aislamiento y aplicación. Siempre prevalece el resultado más reciente de cada
región.

`insufficient_evidence` significa que falta una región o que su simulacro
caducó; `breached` significa que ambas regiones tienen evidencia pero al menos
una incumple un control. Ambos estados impiden afirmar RTO/RPO productivos.

## Simulacro automatizado

`npm run test:restore` exige dos URLs distintas. El destino debe estar vacío y
su nombre debe comenzar con `cobraclaro_restore_`; cualquier otro nombre se
rechaza antes de `pg_restore`.

El comando crea un dump sin propietarios, restaura ACL, compara conteos
financieros y comprueba RLS, RPCs y triggers inmutables. Emite una línea JSON y
registra automáticamente la ejecución como `ci`/`logical_dump`. El workflow
semanal lo ejecuta sobre PostgreSQL desechable. El script rechaza cualquier
intento de etiquetar este mecanismo como `production`.

La ejecución local de referencia restauró el fixture sintético en 1 segundo y
sin diferencias de conteo. Esto prueba el mecanismo, pero no demuestra RTO/RPO
productivos: esos valores requieren volumen real, backup continuo y un entorno
aislado equivalente a producción.

La decisión y sus límites se encuentran en
`docs/ADRS/0014-auditable-disaster-recovery-evidence.md`.

## Respuesta a bloqueo MFA administrativo

El error PostgreSQL `42501` con el mensaje `requiere MFA` no se resuelve
elevando permisos ni usando service role desde el navegador. El administrador
debe abrir Ajustes, registrar o usar su aplicación TOTP y verificar un código
para renovar la sesión en `aal2`. Si TOTP no está disponible, comprobar primero
la configuración de Supabase Auth y luego la hora del dispositivo. Los secretos
de enrolamiento no se registran, no se almacenan localmente y nunca deben
solicitarse en un ticket de soporte.
