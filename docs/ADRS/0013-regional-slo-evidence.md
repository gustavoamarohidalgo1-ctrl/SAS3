# ADR 0013: evidencia regional de SLO sin datos de clientes

## Estado

Aceptado.

## Contexto

La meta 2031 exige disponibilidad mensual de 99.95% y latencia p95 inferior a
300 ms en Perú, Colombia, Ecuador, Chile y México. Los benchmarks locales
protegen contra regresiones, pero no incluyen DNS, TLS, red, región, cold start
ni infraestructura productiva. Tampoco es seguro copiar solicitudes, saldos,
identidades o cuerpos de respuesta a un sistema de métricas.

Se necesita evidencia comparable, idempotente y restaurable que distinga una
brecha real de la ausencia de sondas. Declarar un objetivo en documentación no
puede convertirlo en un SLO demostrado.

## Decisión

Cada sonda externa agrupa una ventana de hasta una hora por país de origen,
región de despliegue, recurso y tipo de autenticación. Solo entrega:

- conteos totales, exitosos, rechazados, 5xx y timeout;
- p50, p95 y p99;
- identidad técnica de la sonda y una referencia de evidencia HTTPS o CI;
- inicio y fin de la ventana.

El contrato rechaza campos adicionales. No acepta organización, usuario,
cliente, búsqueda, clave, cuerpos ni información de contacto. La tabla
`private.api_slo_windows` no está disponible para `anon` ni `authenticated`;
solo `service_role` puede invocar los RPC de ingesta, evaluación y retención.
Las filas son inmutables, salvo la eliminación controlada después de 400 días.

`ingest-slo-window` valida un secreto dedicado con comparación constante,
limita el cuerpo, aplica el contrato compartido y usa una identidad única de
ventana. Repetir exactamente una medición es idempotente; intentar sustituirla
por otros valores falla.

La evaluación define:

- disponibilidad = `(solicitudes - 5xx - timeouts) / solicitudes`;
- los rechazos 4xx/401/403/429 se informan aparte y no consumen disponibilidad;
- latencia = el p95 más alto entre las ventanas incluidas, de forma
  conservadora;
- presupuesto permitido = solicitudes × `0.0005`;
- burn rate = errores de disponibilidad / presupuesto permitido;
- evidencia insuficiente si falta un país, no hay solicitudes o la última
  ventana de cualquiera de las 40 series requeridas tiene más de dos horas.

Una evaluación saludable exige la matriz completa de cinco países, cuatro
recursos (`portfolio`, `client-risks`, `invoices`, `clients`) y dos mecanismos
(`jwt`, `api_key`). El resultado separa series ausentes de series obsoletas.

La evidencia sintética debe originarse fuera del proveedor que aloja la API.
El evaluador puede consultarse con ventanas de 1 hora, 6 horas y 30 días. Una
medición almacenada demuestra lo observado por la sonda, no la residencia
física, alta disponibilidad ni recuperación ante desastre.

## Consecuencias

- Una ausencia de telemetría ya no se interpreta como 100% de disponibilidad.
- El presupuesto de error y la cobertura regional son reproducibles desde
  PostgreSQL y sobreviven al backup.
- La cardinalidad y el riesgo de privacidad permanecen acotados.
- Los códigos 429 requieren una alerta de capacidad separada.
- Deben operarse sondas reales, rotar el secreto y conectar las evaluaciones a
  un sistema de alertas antes de afirmar el SLO productivo.
- Si se requiere depuración por solicitud, se usará correlación temporal con
  logs estructurados de acceso restringido; no se ampliará esta tabla con PII.
