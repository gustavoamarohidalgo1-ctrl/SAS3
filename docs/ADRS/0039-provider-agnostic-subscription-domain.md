# ADR 0039 — Suscripciones y capacidades independientes de la pasarela

## Estado

Aceptado — 2026-07-27.

## Contexto

La tabla `subscriptions` registraba un plan y un estado, pero no existía un
módulo que fuese dueño de esas reglas. La interfaz mostraba precio y límites
fijos, y los identificadores de una futura pasarela estaban modelados junto a
datos consultables por el cliente. Eso impedía reemplazar al proveedor de cobro
sin contaminar el producto y hacía imposible usar capacidades como fuente
autoritativa.

## Decisión

- `subscriptions` es un contexto delimitado del monolito modular.
- El catálogo, los precios regionales y las capacidades pertenecen a
  CobraClaro; una pasarela solo informa transiciones.
- Las referencias de la pasarela y su bitácora idempotente viven en `private`.
- `apply_subscription_provider_event` es la única frontera de escritura del
  adaptador, está reservada a `service_role` y produce auditoría y Outbox en la
  misma transacción.
- `current_subscription()` deriva la organización de la sesión y devuelve una
  proyección sin referencias privadas.
- El rol autenticado no puede consultar directamente `subscriptions`; la
  proyección es su única frontera de lectura.
- React depende de `SubscriptionGateway`, no de Supabase ni de una pasarela.

## Consecuencias

Una repetición exacta del evento no duplica efectos; reutilizar el mismo
identificador con otro contenido falla. Stripe, Mercado Pago u otro proveedor
pueden implementarse detrás del mismo adaptador. Las capacidades ya pueden
gobernar límites de uso, aunque su enforcement transaccional por operación será
una etapa posterior.

Los importes del catálogo se almacenan en unidades menores junto con la moneda
y sus dígitos fraccionarios. Así CLP no se interpreta como una moneda de dos
decimales.

Las capacidades no son decorativas. La migración 012 instala controles
transaccionales sobre las tablas que reciben facturas, miembros, credenciales
API y mensajes salientes. Esto cubre RPC, importaciones e integraciones sin
depender de que React o un futuro cliente móvil recuerden validar el plan. Los
límites numéricos usan bloqueos por organización para impedir sobrepasos bajo
concurrencia; los mensajes entrantes permanecen habilitados para no perder
webhooks.
