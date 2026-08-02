# Broker regional de credenciales de proveedores

El broker resuelve secretos de banco y tributación justo antes de cada trabajo.
Los workers no conservan credenciales entre ejecuciones, de modo que una
rotación se aplica sin reiniciarlos.

## Configuración

Las tres variables son indivisibles:

- `PROVIDER_CREDENTIAL_BROKER_URL`: endpoint HTTPS sin query ni credenciales;
- `PROVIDER_CREDENTIAL_BROKER_TOKEN`: identidad workload del worker;
- `COBRACLARO_DATA_REGION`: `south-america-west` o `north-america`.

Si existe solo una parte, el worker falla cerrado. El JSON
`BANK_PROVIDER_CREDENTIALS` o `TAX_PROVIDER_CREDENTIALS` se usa únicamente
cuando ninguna variable del broker está configurada.

## Solicitud

```http
POST /v1/provider-credentials:resolve
Authorization: Bearer <identidad-workload>
Content-Type: application/json
Accept: application/json
```

```json
{
  "organizationId": "uuid-de-organizacion",
  "integrationKind": "bank",
  "dataRegion": "south-america-west"
}
```

El broker autentica la identidad workload, autoriza exactamente la capacidad y
organización solicitadas y nunca permite consultar otra región.

## Respuesta

```json
{
  "credential": {
    "providerKey": "bank-open-finance-v1",
    "baseUrl": "https://gateway.example",
    "token": "<secreto-efimero>",
    "credentialVersion": "rotation-42",
    "expiresAt": "2026-07-27T14:00:00.000Z",
    "dataRegion": "south-america-west"
  }
}
```

El cliente exige versión, región coincidente y al menos 30 segundos de vigencia.
No sigue redirects, espera como máximo cinco segundos y acepta hasta 32 KiB.
Cada resolución vuelve a consultar al broker; no existe caché de tokens.

Red, 408, 429 y 5xx son temporales. Configuración incompleta, 4xx, región
cruzada, contrato inválido o credencial próxima a vencer fallan de forma
definitiva. Los mensajes nunca contienen endpoint, cuerpo remoto ni secretos.

## Evidencia productiva

La activación productiva debe demostrar:

- almacenamiento de claves dentro de la región declarada;
- rotación que cambia `credentialVersion` sin reiniciar workers;
- revocación de la versión anterior;
- autorización negativa entre dos organizaciones y entre regiones;
- auditoría del identificador de versión, nunca del token;
- disponibilidad y latencia compatibles con los workers.

El control `secretsRegionScoped` de la atestación regional incluye esta
evidencia. El procedimiento verificable está en
`docs/PROVIDER_CREDENTIAL_ATTESTATION.md`. CI solo valida el contrato y no
afirma que exista un broker real.
