# Atestación regional de recuperación

Este contrato convierte el resultado del pipeline de recuperación del proveedor
en evidencia verificable. Su objetivo es impedir que RTO, RPO, regiones,
controles o identidad de release se copien manualmente antes de registrar un
simulacro.

## Observación del proveedor

La observación declara una identidad común y exactamente un simulacro por
región:

```json
{
  "schemaVersion": 1,
  "source": "provider-dr-pipeline-v1",
  "environment": "production",
  "attestationId": "drill-2031-q1",
  "contractDigest": "<dist/dr-recovery-contract.json>",
  "infrastructureContractDigest": "<dist/infrastructure-contract.json>",
  "releaseId": "<releaseId>",
  "releaseManifestSha256": "<dist/release-manifest.sha256>",
  "drills": [
    {
      "dataRegion": "south-america-west",
      "recoveryMode": "pitr",
      "incidentAt": "2031-01-01T22:00:00.000Z",
      "recoveryPointAt": "2031-01-01T21:57:00.000Z",
      "recoveryStartedAt": "2031-01-01T22:02:00.000Z",
      "serviceValidatedAt": "2031-01-01T22:40:00.000Z",
      "controls": {
        "backupEncrypted": true,
        "integrityVerified": true,
        "isolationVerified": true,
        "applicationSmokeVerified": true
      },
      "datasetOrganizationCount": 2000,
      "datasetInvoiceCount": 10000000,
      "evidenceUrl": "https://evidence.example/immutable/dr/south"
    }
  ]
}
```

Producción requiere además `north-america`. El ejemplo tiene una sola región
solo para abreviar y, como está escrito, será rechazado.

RTO y RPO no forman parte de la entrada. El preparador los calcula
respectivamente desde `incidentAt → serviceValidatedAt` y
`recoveryPointAt → incidentAt`. También rechaza:

- otra release, contrato o topología;
- regiones faltantes, adicionales o duplicadas;
- `logical_dump` en producción;
- secuencias temporales imposibles, futuras o de más de siete días;
- campos sensibles;
- conteos negativos o no enteros;
- URLs productivas que no sean HTTPS o incluyan credenciales, query o
  fragmento.

Una brecha real sí se acepta y se marca `objectivesMet=false`. Rechazarla
permitiría ocultar simulacros fallidos; al registrarla, la evaluación más
reciente de la región pasa a `breached`.

## Preparación, verificación y registro

Después de construir la release:

```bash
npm run prepare:dr-attestation -- \
  observation.json dr-attestation.json

npm run verify:dr-attestation -- dr-attestation.json
```

La preparación usa creación exclusiva y no sobrescribe otro artefacto. El
resultado incluye un SHA-256 canónico que liga contrato DR, contrato de
infraestructura, release, manifiesto y ambas regiones.
Cada fila de PostgreSQL recibe además una fuente derivada de la identidad del
pipeline, `attestationId` y topología; así puede rastrearse al artefacto sin
guardar el payload ni revelar sus datos operativos.

La identidad operativa autorizada registra el resultado:

```bash
DATABASE_URL="..." \
DR_ATTESTATION_ALLOW_PRODUCTION=true \
npm run record:dr-attestation -- dr-attestation.json
```

El registrador vuelve a verificar el artefacto contra los archivos actuales
antes de invocar PostgreSQL. La variable de autorización solo habilita la
escritura: no transforma un fallo en éxito. El JSON preparado y los documentos
de `evidenceUrl` se conservan en almacenamiento inmutable con la atestación
OIDC del pipeline.

El contrato demuestra la integridad del handoff. La recuperación productiva
solo queda demostrada cuando un proveedor real ejecuta PITR o failover sobre
infraestructura aislada y la evidencia queda saludable en ambas regiones.
