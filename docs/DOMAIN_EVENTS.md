# Contratos de eventos

Los nombres siguen `<hecho>.v<versión>`. Un evento publicado no cambia de
significado. Los cambios compatibles agregan campos opcionales; los
incompatibles crean una nueva versión.

La definición ejecutable está en `contracts/domain-events.json` y su línea base
publicada en `contracts/baselines/`. `npm run test:event-contracts` impide
eliminar eventos o campos existentes y comprueba que cada versión se emita desde
el esquema. La tabla de esta página es una explicación humana; el JSON es el
contrato que valida CI.

## Sobre común

```json
{
  "id": "uuid",
  "organizationId": "uuid",
  "type": "payment.registered.v1",
  "aggregateId": "uuid",
  "occurredAt": "2026-07-27T10:00:00-05:00",
  "correlationId": "uuid",
  "causationId": "uuid",
  "payload": {}
}
```

La tabla `outbox_events` separa tipo y versión para facilitar consultas. El
adaptador de publicación construirá este sobre antes de enviar.

## Eventos iniciales

| Evento | Agregado | Campos requeridos del payload |
|---|---|---|
| `invoice.created.v1` | factura | `number`, `amount`, `currency`; `sourceKind`, `sourceProvider` y `stagedDocumentId` son opcionales |
| `invoices.imported.v1` | importación | `count`, `invoiceIds`, `currency` |
| `payment.registered.v1` | factura | `paymentId`, `amount`, `currency`, `method` |
| `payment-promise.registered.v1` | factura | `promiseId`, `promisedFor`, `promisedAmount`, `currency` |
| `credit-evaluation.recorded.v1` | cliente | `evaluationId`, `requestedAmount`, `availableCredit`, `currency`, `decision` |
| `message.queued.v1` | mensaje | `clientId`, `invoiceId`, `template` |
| `organization.provisioned.v1` | organización | `countryCode`, `currency`, `dataRegion`; nunca nombre ni identificador fiscal |
| `tax-sync.queued.v1` | sincronización tributaria | `provider`, `dateFrom`, `dateTo` |
| `tax-sync.completed.v1` | sincronización tributaria | `provider`, `documents` |
| `tax-document.rejected.v1` | documento tributario | `provider`, `externalId` |
| `bank-sync.queued.v1` | sincronización bancaria | `provider`, `dateFrom`, `dateTo` |
| `bank-sync.completed.v1` | sincronización bancaria | `provider`, `movements` |
| `bank-movement.reconciled.v1` | movimiento bancario | `invoiceId`, `paymentId`, `amount`, `currency` |
| `bank-movement.ignored.v1` | movimiento bancario | `provider`, `externalId` |
| `api_client.created.v1` | cliente API | `keyPrefix`, `scopes`, `expiresAt`; nunca correo ni secreto |
| `api_client.rotated.v1` | cliente API | `keyPrefix` |
| `api_client.revoked.v1` | cliente API | ninguno |

## Garantías

- Entrega al menos una vez: un consumidor debe tolerar duplicados por `id`.
- Fan-out durable: `publishedAt` indica distribución; la terminación individual
  vive en `outbox_deliveries` y es única por evento/consumidor.
- Orden: solo se garantiza dentro de un agregado cuando el publicador conserva
  la secuencia.
- Datos sensibles: el payload lleva identificadores y datos mínimos; nunca
  tokens, credenciales ni cuerpos completos innecesarios.
- Dinero: todo importe publicado incluye su código ISO 4217; un consumidor
  nunca infiere moneda por país, símbolo o configuración actual.
- Retención: el Outbox operativo se purga después de publicación según política;
  la auditoría conserva evidencia con su regla independiente.
- Fallos: después del límite de reintentos, la entrega del consumidor permanece
  fallida para revisión; el evento conserva que su fan-out sí fue publicado.
