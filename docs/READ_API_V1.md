# Read API v1

La frontera pública de lectura vive en `read-api-v1` y su contrato OpenAPI está
en `docs/openapi/read-api-v1.yaml`.

Cada build publica además `/developers/` y
`/developers/openapi.json`. La guía se genera directamente desde OpenAPI, no
usa JavaScript ni recursos externos y forma parte del manifiesto SHA-256 de la
release.

## Garantías

- JWT para sesiones humanas o API key para integradores; la organización nunca
  se recibe como parámetro.
- RLS/RPCs resuelven la organización del JWT; la ruta de API key la deriva de
  una credencial validada dentro de una única función privilegiada.
- solo `GET` y `OPTIONS`;
- respuestas `private, no-store`;
- versión mayor, revisión, ciclo de vida y correlación en cada respuesta;
- páginas de máximo 100 filas;
- cursores opacos que un consumidor no debe interpretar;
- errores internos sin SQL, nombres de tablas ni datos personales.
- API keys con scopes por recurso, expiración obligatoria y cuota atómica.

Ejemplo:

```http
GET /functions/v1/read-api-v1/invoices?status=overdue&pageSize=50
Authorization: Bearer <jwt>
```

Un integrador usa el mismo contrato:

```http
GET /functions/v1/read-api-v1/portfolio
Authorization: Bearer cc_live_<prefix>_<secret>
```

Las respuestas autenticadas con API key incluyen
`X-RateLimit-Limit`, `X-RateLimit-Remaining` y `X-RateLimit-Reset`. Al agotar el
minuto reciben `429` y `Retry-After`. Un scope ausente responde `403`; una clave
desconocida, vencida o revocada responde siempre `401`.

Todas las respuestas, incluidos los errores, incluyen:

```http
X-API-Version: 2026-07-27
X-API-Major-Version: 1
X-API-Lifecycle: active
```

Mientras el estado sea `active` no se envían `Deprecation`, `Sunset` ni `Link`.

## Sandbox aislado

Una API key creada con entorno `sandbox` conserva autenticación, scopes, cuota,
filtros y cursores de v1, pero nunca ejecuta los read models financieros.
`read-api-v1` responde desde un adaptador sintético y agrega:

```http
X-API-Environment: sandbox
```

El objeto `data` contiene `sandbox: true` y un aviso explícito. Clientes,
facturas, identificadores e importes son ficticios. PostgreSQL también rechaza
la ejecución autoritativa directa para esa credencial, de modo que el
aislamiento no depende únicamente del branch del Edge.

Una clave `production` incluye `X-API-Environment: production` y accede
solamente a la organización derivada de su credencial.

La página siguiente reutiliza literalmente `data.nextCursor`:

```http
GET /functions/v1/read-api-v1/invoices?cursor=<opaque-token>
Authorization: Bearer <jwt>
```

## Compatibilidad

Dentro de v1 solo se permiten campos nuevos opcionales, recursos nuevos y
valores documentados que no cambien la interpretación existente. Renombrar,
eliminar, cambiar tipo o modificar semántica requiere v2.

`READ_API_LIFECYCLE` y `x-cobraclaro-lifecycle` son el contrato ejecutable. Una
versión futura solo puede cambiar a `deprecated` si declara documentación HTTPS
y al menos 365 días entre `Deprecation` y `Sunset`. El runtime usa el formato de
fecha estructurada de RFC 9745 para `Deprecation` y fecha HTTP de RFC 8594 para
`Sunset`. Los gates, probes regionales, carga y smoke tests verifican el estado.

## Ciclo de vida de una API key

`owner` o `admin` administran credenciales con RPCs autenticados:

- `create_api_client`: entrega `apiKey` una sola vez;
- `rotate_api_client`: invalida inmediatamente el secreto anterior;
- `revoke_api_client`: es idempotente y corta todo acceso;
- la tabla `api_clients` permite inventariar prefijo, scopes, cuota, expiración
  y último uso sin exponer el hash.

Los scopes v1 son `portfolio:read`, `client-risks:read`, `invoices:read` y
`clients:read`. Una clave expira como máximo a los 366 días, una organización
puede mantener hasta 20 activas y la cuota permitida es de 10 a 3,000
solicitudes por minuto.

La aplicación o el operador debe copiar el secreto al crearlo. No se registra
en auditoría, Outbox, telemetría ni tablas públicas. Si se pierde, se rota; no
existe recuperación.

## Estado de publicación

El contrato, la Edge Function y sus gates están implementados. No se considera
una API pública de disponibilidad general hasta disponer de:

- métricas por recurso en el entorno desplegado;
- pruebas desde Perú, Colombia, Ecuador, Chile y México;
- despliegue público del artefacto `/developers/` y del endpoint regional;
- decisión de OAuth para integraciones delegadas.

El harness HTTP local no sustituye estas condiciones.
