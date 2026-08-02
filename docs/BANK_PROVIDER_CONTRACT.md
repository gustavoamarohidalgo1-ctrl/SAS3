# Contrato de gateway bancario v1

La conexión específica de cada banco o agregador queda detrás de un gateway
operado y autorizado. CobraClaro no conoce formatos propietarios, SDKs ni
credenciales bancarias del navegador.

## Solicitud

```http
GET /v1/movements?from=2026-07-01&to=2026-07-31
Authorization: Bearer <secreto del servidor>
Accept: application/json
```

El periodo es inclusivo, usa `AAAA-MM-DD` en la zona de la organización y no
supera 366 días. El gateway debe responder en menos de 30 segundos.

## Respuesta canónica

```json
{
  "movements": [
    {
      "externalId": "bank-operation-123",
      "occurredAt": "2026-07-27T10:00:00-05:00",
      "amount": 600,
      "currency": "PEN",
      "direction": "credit",
      "reference": "Pago F001-100"
    }
  ]
}
```

Reglas:

- máximo 5,000 movimientos por lote;
- `externalId` es estable por proveedor y admite hasta 200 caracteres;
- `reference` admite hasta 500 caracteres y puede estar vacía;
- `amount` siempre es positivo; `direction` distingue `credit` y `debit`;
- moneda y precisión deben coincidir con la organización;
- `occurredAt` es RFC 3339 y debe pertenecer al periodo solicitado;
- no se almacena el payload crudo, solo campos canónicos y su SHA-256.

## Selección y credenciales

Los adaptadores iniciales son `bank-open-finance-v1` y
`bank-aggregator-v1`. `BANK_PROVIDER_CREDENTIALS` es un secreto JSON indexado
por `organization_id`, con `providerKey`, `baseUrl` HTTPS y `token`; queda como
adaptador de transición cuando el broker regional no está configurado.

Solo `process-bank-sync` puede leerlo. Cambiar de banco conserva el contrato o
introduce otra versión; nunca cambia el significado de una versión existente.
La resolución de credenciales y el transporte se inyectan en
`createBankMovementFetcher`, por lo que un secret manager o un agregador nuevo
no modifica el worker ni el dominio.

Todos los adaptadores atraviesan el mismo runtime externo: rechaza URLs no
HTTPS y credenciales cruzadas, deshabilita redirects, aplica timeout de 30
segundos y limita el cuerpo a 2 MiB antes de normalizar. Sus errores públicos
no contienen URL, token ni cuerpo del proveedor y distinguen fallos temporales
de rechazos definitivos.

En producción regional se configuran `PROVIDER_CREDENTIAL_BROKER_URL`,
`PROVIDER_CREDENTIAL_BROKER_TOKEN` y `COBRACLARO_DATA_REGION`. Cada trabajo
obtiene una versión efímera nueva; consulte
`docs/PROVIDER_CREDENTIAL_BROKER.md`.

## Conciliación

El proveedor solo deposita movimientos pendientes. No crea pagos ni cambia
saldos. La aplicación presenta una sugerencia explicable:

- referencia y monto exactos: 100%;
- referencia y pago parcial válido: 94%;
- único saldo con monto exacto: 82%.

Una persona confirma o ignora. `review_bank_movement` vuelve a comprobar
tenant, moneda, dirección y saldo dentro de la misma transacción que crea el
pago. Un débito nunca se convierte en pago y un excedente nunca se trunca ni se
descarta. La distribución de un movimiento entre varias facturas requerirá un
caso de uso versionado futuro.
