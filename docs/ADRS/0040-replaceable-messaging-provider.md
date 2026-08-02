# ADR 0040 — Proveedor de mensajería reemplazable

## Estado

Aceptado — 2026-07-27.

## Contexto

El worker de mensajes implementaba directamente la URL, autenticación, payload
y respuesta de Meta. Aunque la cola era robusta, reemplazar el proveedor
obligaba a modificar la orquestación de reintentos y persistencia.

## Decisión

- `process-messages` solo reclama trabajo, valida consentimiento, invoca
  `sendTemplateMessage` y persiste el resultado canónico.
- `_shared/messaging-providers.ts` contiene el puerto y el registro de
  adaptadores. Existen adaptadores para Meta y para un contrato HTTP genérico.
- Cada conexión identifica `provider_key` y `provider_account_id`; el antiguo
  `phone_number_id` se conserva durante una migración expandible.
- Las credenciales se resuelven por organización desde
  `MESSAGE_PROVIDER_CREDENTIALS` y nunca pasan por el navegador o la base
  pública.
- Webhooks de Meta se normalizan a estados y mensajes canónicos antes de tocar
  persistencia. Estados desconocidos se descartan y un payload que mezcla
  cuentas se rechaza.
- La verificación de Edge Functions prohíbe `fetch`, secretos de Meta o URLs de
  Meta dentro del worker.

## Consecuencias

Agregar un proveedor de salida ya no cambia la cola ni la semántica de
reintentos. Un proveedor con firma o webhook propios todavía necesita su
adaptador de verificación de entrada, pero su payload no puede propagarse al
dominio. Las conexiones existentes migran automáticamente a
`meta-whatsapp-v1`.
