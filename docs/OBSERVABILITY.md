# Observabilidad regional de la API

## Errores de capacidades del navegador

`CapabilityBoundary` emite `cobraclaro:capability-error`.
`installCapabilityTelemetry` valida la capacidad y la entrega mediante
`OperationalTelemetryGateway`. En Supabase, el adaptador invoca
`ingest-client-telemetry` usando la sesión vigente; la función vuelve a validar
el JWT y escribe `client.capability_error` como log estructurado.

El payload contiene únicamente `capability` y `releaseId`. La región se toma
de `DEPLOYMENT_REGION` en el servidor. Está prohibido incluir organización,
usuario, correo, URL, contenido de factura o detalle del error. El runtime
local utiliza un adaptador nulo.

En producción, el proveedor de logs agrupa el evento por región, release y
capacidad y alerta ante cualquier incremento después de un release. La función
aplica 20 eventos por minuto mediante dos barreras: memoria local acotada para
absorber ráfagas y `consume_client_telemetry_quota()` para compartir la decisión
atómica entre todas las instancias del proyecto regional. El RPC deriva el actor
del JWT, su tabla es privada y la función Edge no usa `service_role`. Hasta
aprovisionar el sink y comprobar la alerta, estos eventos no forman parte de la
evidencia SLO de 30 días.

Los fallos interactivos utilizan un error estructurado con código, mensaje
seguro, estado HTTP, posibilidad de reintento y UUID de operación. El navegador
muestra una referencia corta. `ingest-client-telemetry` recibe el UUID completo
para correlación, pero su contrato prohíbe mensajes libres y dimensiones
personales.

## Propósito

Este mecanismo convierte los objetivos de disponibilidad 99.95% y p95 menor o
igual a 300 ms en evidencia agregada y verificable. No reemplaza las métricas
del proveedor ni demuestra por sí solo que producción cumple el SLO.

## Flujo de evidencia

```text
Sondas externas: PE / CO / EC / CL / MX
                 |
                 v
ingest-slo-window + secreto dedicado
                 |
                 v
private.api_slo_windows (inmutable, agregada, 400 días)
                 |
                 v
evaluate_api_slo(1 h / 6 h / 30 d)
                 |
                 v
alertas, presupuesto de error y revisión de release
```

Cada país debe probar los cuatro recursos de `read-api-v1` con JWT y API key:
son 40 series obligatorias. La sonda debe ejecutarse fuera del proveedor de
CobraClaro para observar DNS, TLS, routing y red. Una serie ausente aparece en
`missingSeries`; una que no produjo datos durante dos horas aparece en
`staleSeries`.

La credencial de las series `api_key` debe ser `production`. El probe exige
`X-API-Environment: production` y clasifica una respuesta sandbox como error
del servidor, evitando incorporar datos sintéticos a la evidencia SLO.

El colector y la matriz operativa están definidos en
`scripts/run-regional-slo-probe.ts` y `.github/workflows/regional-slo-probes.yml`.
Su aprovisionamiento, secrets, runners físicos y activación se describen en
`docs/REGIONAL_PROBES.md`.

## Ingesta

La función se despliega con validación JWT desactivada porque utiliza el header
privado `x-slo-ingest-secret`. El secreto es exclusivo de este flujo y no debe
coincidir con ningún `WORKER_SECRET_*`.

Ejemplo de cuerpo:

```json
{
  "source": "synthetic-prod-v1",
  "countryCode": "PE",
  "deploymentRegion": "south-america-west",
  "resource": "portfolio",
  "authenticationType": "api_key",
  "windowStart": "2026-07-27T15:00:00Z",
  "windowEnd": "2026-07-27T15:05:00Z",
  "requestCount": 1000,
  "successCount": 994,
  "rejectedCount": 4,
  "serverErrorCount": 1,
  "timeoutCount": 1,
  "p50Ms": 92,
  "p95Ms": 241,
  "p99Ms": 488,
  "evidenceUrl": "https://monitor.example.test/runs/01J..."
}
```

Los cinco conteos deben sumar `requestCount`; los percentiles deben estar
ordenados y la ventana no puede superar una hora. La ingesta acepta ventanas de
los últimos ocho días y tolera cinco minutos de desfase futuro.

No se envían `organizationId`, identificadores de personas, URLs con consultas,
payloads, claves, saldos ni cuerpos. El contrato rechaza cualquier campo no
declarado.

## Evaluación

Solo un backend con `service_role` puede ejecutar:

```sql
select public.evaluate_api_slo(clock_timestamp(), interval '1 hour');
select public.evaluate_api_slo(clock_timestamp(), interval '6 hours');
select public.evaluate_api_slo(clock_timestamp(), interval '30 days');
```

Estados:

- `healthy`: las 40 series están presentes, frescas, cubren al menos 99% de los
  intervalos de 15 minutos de cada serie, la disponibilidad es igual o mayor a
  99.95% y el peor p95 es igual o menor a 300 ms;
- `breached`: existe evidencia suficiente y falla disponibilidad o latencia;
- `insufficient_evidence`: faltan datos, un país o frescura.

`burnRate = 1` significa que la tasa de errores de la ventana consume el
presupuesto al ritmo exacto permitido. Un valor 10 lo consume diez veces más
rápido. Los rechazos se exponen en `rejectionPercent`, pero únicamente 5xx y
timeouts consumen disponibilidad.

`undercoveredSeries` impide que una muestra reciente represente falsamente una
hora, seis horas o 30 días. Para 30 días se esperan 2,880 intervalos por serie
y se requieren al menos 2,852. Las fuentes duplicadas dentro del mismo
intervalo no aumentan la cobertura.

La vista agregada para operación está documentada en
`docs/PRODUCTION_READINESS.md`.

## Alertas mínimas

- Página inmediata si las evaluaciones de 1 hora y 6 horas están `breached` y
  presentan burn rates de al menos 14.4 y 6, respectivamente.
- Página por latencia si p95 supera 300 ms durante tres ventanas consecutivas
  de cinco minutos en dos o más países.
- Alerta de telemetría si `insufficient_evidence` dura más de dos horas o falta
  cualquiera de los cinco países.
- Alerta de capacidad si `rejectionPercent` aumenta sostenidamente o aparecen
  429, aunque la disponibilidad continúe saludable.
- Bloqueo de ampliación de un release si el SLO de 6 horas está `breached`;
  rollback o desactivación del feature flag según el runbook.
- Revisión mensual de la evaluación de 30 días y del
  `errorBudgetRemaining`. Con presupuesto agotado, se priorizan fiabilidad y
  capacidad antes de nuevas funciones de riesgo comparable.

La decisión de ampliar o revertir una entrega también consulta
`evaluate_release_readiness`. Sus métricas de transición, rollback y frecuencia
se conservan por separado de las ventanas SLI; véase
`docs/RELEASE_EVIDENCE.md`.

## Runbook de brecha

1. Confirmar que existen ventanas recientes para los cinco países y separar
   caída de sonda de caída de API.
2. Comparar país, región, recurso, autenticación y tipo de error; no consultar
   PII para clasificar el incidente.
3. Correlacionar por tiempo con los eventos estructurados de `read-api-v1`,
   duración de base de datos, espera del pool, logs del proveedor y estado
   regional.
4. Si coincide con un release, detener la ampliación y revertir el artefacto o
   el feature flag compatible.
5. Si domina 429, revisar cuotas y capacidad; no clasificarlo como 5xx.
6. Si domina timeout/5xx, aislar dependencia, saturación o región y proteger las
   mutaciones financieras antes de aumentar conexiones.
7. Registrar inicio, mitigación, presupuesto consumido y evidencia de
   recuperación. No modificar ventanas ya almacenadas.

## Retención y recuperación

`process-retention` ejecuta diariamente `purge_api_slo_windows`; la política
predeterminada conserva 400 días para cubrir trece revisiones mensuales. La
eliminación solo puede atravesar el RPC controlado. El simulacro de backup
compara conteos, permisos, trigger de inmutabilidad, fila sintética y evaluación
restaurada.
