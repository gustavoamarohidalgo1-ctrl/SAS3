# Command API v1

`command-api-v1` es la frontera HTTP para aplicaciones oficiales web y móvil.
No sustituye los RPC financieros: solo valida el transporte y delega en ellos.

## Seguridad

- `Authorization: Bearer <Supabase JWT>` es obligatorio.
- Las claves `cc_live_*` son rechazadas.
- La organización se deriva del JWT; ningún body o query acepta tenant.
- El cliente usa `Idempotency-Key` estable al reintentar.
- `owner/admin` necesita una sesión `aal2` para mutaciones; la respuesta será
  `403 mfa_required` si falta el segundo factor.
- La función usa la clave anónima y conserva el JWT en cada RPC. Nunca usa
  service role.
- El body debe ser JSON y no puede superar 16 KiB.

## Comandos

| Ruta | RPC autoritativo | Resultado |
| --- | --- | --- |
| `POST /invoices` | `create_invoice` | factura y evento |
| `POST /payments` | `register_payment` | pago, saldo y evento |
| `POST /payment-promises` | `register_payment_promise` | promesa y evento |
| `POST /credit-evaluations` | `record_credit_evaluation` | decisión explicable |

Ejemplo:

```bash
curl --fail-with-body \
  --request POST \
  --header "Authorization: Bearer ${SUPABASE_JWT}" \
  --header "Content-Type: application/json" \
  --header "Idempotency-Key: mobile-invoice-0001" \
  --data '{
    "clientId": "10000000-0000-4000-8000-000000000100",
    "number": "F-001",
    "issuedAt": "2026-07-27",
    "dueAt": "2026-08-27",
    "currency": "PEN",
    "amount": 1250.50
  }' \
  "https://<project>.supabase.co/functions/v1/command-api-v1/invoices"
```

El contrato descargable se publica en
`/developers/command-openapi.json`. `409 idempotency_conflict` significa que la
misma clave fue usada con otro contenido; el cliente debe corregir su generador,
no crear reintentos con claves aleatorias.

## Errores estables

Los RPC nuevos deben emitir SQLSTATE del dominio y no obligar a la frontera HTTP
a interpretar el texto del error:

| SQLSTATE | HTTP | Código público |
| --- | ---: | --- |
| `CCMFA` | 403 | `mfa_required` |
| `CCFOR` | 403 | `forbidden` |
| `CC404` | 404 | `resource_not_found` |
| `CCIDM` | 409 | `idempotency_conflict` |
| `CCVAL` | 422 | `command_rejected` |

`create_invoice`, `register_payment` y `register_payment_promise` ya traducen
sus errores en la frontera SQL a estos códigos. La clasificación textual se
conserva temporalmente para los demás RPC heredados; no debe utilizarse en
comandos nuevos.

Los clientes oficiales deben consumir preferentemente el SDK descrito en
`docs/CLIENT_SDK.md`, que conserva este contrato sin asumir framework ni
almacenamiento.
