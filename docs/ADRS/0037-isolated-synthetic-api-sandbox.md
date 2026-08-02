# ADR 0037: sandbox API sintético y aislado

## Estado

Aceptado — 2026-07-27.

## Contexto

Las credenciales API ya tenían un campo `environment`, pero tanto `sandbox`
como `production` ejecutaban los mismos RPC financieros. La etiqueta sugería
un aislamiento que no existía y podía hacer que una prueba de integración
leyera cartera real.

Un sandbox público necesita conservar autenticación, scopes, cuota, paginación
y forma HTTP sin depender de datos de clientes ni duplicar el núcleo
transaccional.

## Decisión

Después de validar hash, expiración, scope y cuota, PostgreSQL devuelve
`apiEnvironment` y moneda regional. `read-api-v1` selecciona:

- `production`: ejecuta el RPC financiero autoritativo;
- `sandbox`: usa `createSandboxReadApiData`, un adaptador puro con clientes,
  facturas y métricas explícitamente sintéticos.

Ambos caminos usan el mismo parser, sobre, cursores opacos, lifecycle y
rate-limit. Las respuestas con API key incluyen `X-API-Environment`; los datos
sandbox incluyen `sandbox: true` y un aviso visible.

PostgreSQL aplica una segunda barrera:
`execute_authorized_read_api_request` devuelve `status=sandbox` antes de fijar
el actor o consultar cualquier read model cuando la credencial no es
`production`. Así, un error futuro en el Edge no basta para alcanzar tablas
financieras.

## Consecuencias

- Una clave sandbox nunca devuelve nombres, identificadores, importes o
  facturas de la organización propietaria.
- Integradores pueden probar los cuatro recursos, filtros y cursores con el
  mismo contrato v1.
- La moneda sintética sigue el paquete regional, sin incorporar PII.
- El dataset es demostrativo y no sirve para validar cálculos contables reales.
- La disponibilidad general aún requiere publicar el endpoint y la
  documentación, además del onboarding contractual.
