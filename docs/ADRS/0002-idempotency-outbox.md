# ADR 0002: idempotencia y Outbox transaccional

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

Los clientes, webhooks y workers pueden repetir solicitudes. Además, publicar a
un proveedor externo dentro de una transacción deja una ventana de pérdida o
duplicación.

## Decisión

Cada mutación financiera recibe una clave idempotente por organización. La
operación modifica el agregado y escribe su evento Outbox en la misma
transacción. Workers reclaman lotes con bloqueo, publican con entrega al menos
una vez y marcan `published_at` únicamente después de recibir confirmación.

## Consecuencias

Los consumidores deben deduplicar por ID de evento. Las claves tienen
vencimiento y conservan el hash de la solicitud para rechazar reutilización con
un cuerpo diferente. La cola necesita alertas por antigüedad, reintentos y
eventos agotados.
