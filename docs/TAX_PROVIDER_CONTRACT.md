# Contrato de gateway tributario v1

La autoridad o PSE/OSE específico queda detrás de un gateway operado y
autorizado. CobraClaro no conoce su SDK ni respuesta propietaria.

## Solicitud

```http
GET /v1/receivables?from=2026-07-01&to=2026-07-31
Authorization: Bearer <secreto del servidor>
Accept: application/json
```

El periodo es inclusivo, usa `AAAA-MM-DD` y no puede superar 366 días. El
gateway debe responder en menos de 30 segundos; si necesita más tiempo debe
resolver su propio trabajo asíncrono antes de exponer el resultado.

## Respuesta canónica

```json
{
  "documents": [
    {
      "externalId": "proveedor-123",
      "clientTaxId": "identificador-fiscal",
      "number": "F001-123",
      "issuedAt": "2026-07-01",
      "dueAt": "2026-07-31",
      "currency": "PEN",
      "amount": 123.45
    }
  ]
}
```

Reglas:

- máximo 5,000 documentos por lote;
- `externalId` es estable dentro del proveedor;
- `externalId` admite hasta 200 caracteres; `clientTaxId` y `number`, hasta 100;
- moneda y precisión deben coincidir con la organización;
- vencimiento no puede preceder a emisión;
- los importes no se redondean silenciosamente;
- campos adicionales se ignoran y nunca se almacenan como payload crudo.

Una respuesta válida entra en `tax_documents_staging`. No crea facturas, no
modifica saldos y no registra pagos. La incorporación al núcleo exige un caso
de uso posterior con revisión de cliente, duplicados e idempotencia.

## Promoción revisable

`review_tax_document` es la única frontera que transforma staging en cartera.
Exige una decisión humana `import` o `reject`. Para importar, resuelve el
cliente por identificador fiscal normalizado, valida la moneda y rechaza
números u orígenes ya usados. La factura conserva `source_kind=tax_document`,
`source_provider` y `source_external_id`; staging registra factura, actor y
fecha de revisión.

Un rechazo exige motivo y emite auditoría/evento, pero no crea ni modifica
facturas. El frontend no tiene permisos `INSERT`, `UPDATE` o `DELETE` sobre
staging ni sobre facturas.

## Selección y credenciales

Cada paquete regional declara un `provider_key` versionado:
`tax-pe-v1`, `tax-co-v1`, `tax-ec-v1`, `tax-cl-v1` o `tax-mx-v1`.

`TAX_PROVIDER_CREDENTIALS` es un secreto JSON transitorio indexado por `organization_id`.
Cada entrada contiene `providerKey`, `baseUrl` HTTPS y `token`. Solo
`process-tax-sync` puede leerlo; no se guarda en PostgreSQL, no usa variables
`VITE_*` y nunca aparece en logs.

Cambiar de proveedor conserva este contrato o introduce una nueva versión. No
se cambia el significado de una clave existente.

La resolución del secreto, transporte y catálogo de adaptadores se inyectan en
`createTaxDocumentFetcher`. Todos atraviesan el mismo runtime seguro que banco:
HTTPS obligatorio, redirects deshabilitados, timeout de 30 segundos, respuesta
máxima de 2 MiB y errores públicos sin secretos. Esto permite sustituir el
secret manager o proveedor sin cambiar el worker ni las reglas de staging.
El despliegue regional usa el broker descrito en
`docs/PROVIDER_CREDENTIAL_BROKER.md`; el JSON solo se consulta cuando el broker
está completamente ausente.

## Entrega y fallos

`enqueue_tax_sync` deduplica por organización y clave idempotente.
`process-tax-sync` reclama mediante lease exclusivo, valida el lote con el caso
de uso compartido y confirma en una transacción. Los fallos usan backoff
exponencial y dejan de reclamarse después de seis intentos.
