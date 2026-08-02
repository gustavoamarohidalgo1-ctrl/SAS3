# Contrato de atestación de infraestructura

El pipeline del proveedor transforma su plan y sus comprobaciones reales en una
observación JSON. No debe incluir credenciales, endpoints privados, nombres de
clientes ni datos financieros.

## Forma de la observación

```json
{
  "schemaVersion": 1,
  "source": "provider-pipeline-v1",
  "environment": "production",
  "attestationId": "deploy-2031.1",
  "contractDigest": "<dist/infrastructure-contract.json>",
  "releaseId": "<releaseId>",
  "releaseManifestSha256": "<dist/release-manifest.sha256>",
  "regions": [
    {
      "dataRegion": "south-america-west",
      "computeProvider": "compute-port-v1",
      "databaseProvider": "database-port-v1",
      "apiZones": ["south-a", "south-b"],
      "databaseZones": ["south-a", "south-b"],
      "controls": {
        "loadBalancerHealthVerified": true,
        "databaseHaVerified": true,
        "pitrEnabled": true,
        "backupsEncrypted": true,
        "privateNetworkingEnabled": true,
        "secretsRegionScoped": true,
        "dataResidencyVerified": true
      },
      "evidenceUrl": "https://evidence.example/immutable/south",
      "observedAt": "2031-01-01T23:30:00.000Z"
    }
  ]
}
```

`secretsRegionScoped=true` incluye las credenciales de proveedores externos.
La evidencia debe demostrar broker desplegado en la región, rechazo
interregional, rotación sin reiniciar workers y revocación de la versión
anterior conforme a `docs/PROVIDER_CREDENTIAL_BROKER.md`. El JSON de transición
no satisface este control en producción.

Producción requiere además el registro equivalente para `north-america`. El
ejemplo muestra una sola región únicamente para abreviar; así escrito será
rechazado.

## Preparación y registro

Después de construir y verificar la release:

```bash
npm run prepare:infrastructure-attestation -- \
  observation.json infrastructure-attestation.json
```

El comando crea la salida de manera exclusiva: no sobrescribe un artefacto
existente. El digest de topología combina el contrato, la release y el digest
de su manifiesto; por eso dos regiones no pueden atestar versiones diferentes.

El pipeline autorizado registra el artefacto:

```bash
DATABASE_URL="..." \
INFRASTRUCTURE_ATTESTATION_ALLOW_PRODUCTION=true \
npm run record:infrastructure-attestation -- \
  infrastructure-attestation.json
```

La autorización no prueba los controles. Solo permite escribir después de que
el preparador haya validado dos regiones, zonas distintas, vigencia, URLs HTTPS,
ausencia de campos sensibles y coincidencia exacta con la release. El archivo y
los documentos enlazados por `evidenceUrl` deben conservarse junto con la
atestación OIDC del release.
