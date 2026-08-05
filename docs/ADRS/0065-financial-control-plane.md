# ADR 0065: plano de control financiero verificable

Estado: aceptado — 2026-08-03.

## Contexto

Los pagos masivos, las reglas automáticas y las integraciones de pago requieren
controles que no dependan de estado local del navegador. La salud operativa y
la auditoría tampoco pueden presentarse como evidencia si proceden de datos de
demostración.

## Decisión

- El pago masivo permanece atómico e idempotente. Cada organización puede
  activar un umbral financiero; sobre él se exige una aprobación exacta,
  vigente, de otra persona y consumible una sola vez.
- Las reglas de cobranza admiten versiones revisables. La obligatoriedad de
  publicación aprobada se activa por organización para permitir un despliegue
  progresivo.
- La pasarela se integra mediante un contrato reemplazable. La creación usa
  JWT, RPC tenant-aware e idempotencia; el webhook usa HMAC-SHA256, deduplicación
  por evento y una máquina de estados que impide regresiones terminales.
- Los comprobantes, intentos y eventos del proveedor se persisten separados de
  los pagos conciliados. Un webhook nunca crea por sí solo un pago contable.
- Cada evento de auditoría incorpora secuencia, hash previo y hash propio por
  organización. La verificación exige rol administrativo y AAL2.
- La vista de confiabilidad consume `workspace_operational_health()` y conserva
  el estado “sin verificar” cuando no obtiene evidencia autoritativa.

## Despliegue y reversibilidad

Los controles de umbral y publicación son optativos por defecto. La migración
es `expand`: añade tablas, columnas, índices y RPC sin eliminar contratos
anteriores. Para desactivar el comportamiento basta poner el umbral en `NULL`
o `enforce_rule_approval = false`; los registros de evidencia se conservan.

## Verificación

- `npm run test:financial-control-plane`
- `npm run test:bulk-payment-concurrency`
- `npm run test:provider-sandbox`
- `npm run test:edge-function-auth`
- `npm run test:feature-chunks`

La conexión a una pasarela real sigue requiriendo credenciales por organización
en `PAYMENT_PROVIDER_CREDENTIALS` y el registro del webhook HTTPS en el proveedor.
