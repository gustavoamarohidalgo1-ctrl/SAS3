# Atestación de credenciales regionales

El artefacto `provider-credential-contract.json` viaja dentro de cada release.
Su digest fija regiones, integraciones, controles y vigencia máxima. Una
observación productiva solo es válida para el manifiesto exacto desplegado.

## Evidencia requerida

Cada una de `south-america-west` y `north-america` declara:

- proveedor del broker, KMS e identidad workload;
- rotación de `bank` y `tax`;
- SHA-256 de la versión anterior y activa, nunca sus nombres o secretos;
- fecha de rotación y vencimiento de la versión activa;
- rechazo cruzado entre organizaciones y regiones;
- revocación de la versión anterior;
- redacción de auditoría;
- URL HTTPS de evidencia sin query ni credenciales.

La observación debe tener menos de 24 horas, cada rotación menos de 90 días y
la versión activa al menos 30 segundos restantes. Producción exige ambas
regiones; staging acepta únicamente `south-america-west` y permite evidencia
`ci://`.

## Preparación

Construya primero la release exacta:

```sh
VITE_RELEASE_ID=release-2031.1 npm run build
npm run prepare:provider-credential-attestation -- \
  observation.json prepared-attestation.json
npm run verify:provider-credential-attestation -- \
  prepared-attestation.json
```

La preparación usa creación exclusiva y no sobrescribe una atestación
existente. El resultado contiene `attestationDigest`, digest de contrato,
identidad de release y dos registros normalizados.

## Registro inmutable

Después de verificar, el pipeline autorizado registra cada región mediante:

```sh
DATABASE_URL=postgresql://... \
PROVIDER_CREDENTIAL_ATTESTATION_ALLOW_PRODUCTION=true \
npm run record:provider-credential-attestation -- \
  prepared-attestation.json
```

El comando vuelve a validar contrato, release, manifiesto y digest antes de
invocar PostgreSQL. La escritura productiva requiere la variable de
confirmación explícita. `record_provider_credential_evidence` es idempotente:
repetir el mismo registro devuelve `duplicate=true`; reutilizar la identidad
con otro contenido falla.

Las filas viven en `private.provider_credential_evidence`, no contienen
organización ni secretos, son inmutables mediante trigger y solo `service_role`
puede registrar, evaluar o aplicar retención. El evaluador exige ambas regiones
y un mismo digest. La retención operativa es de siete años y solo se ejecuta
por el RPC dedicado.

## Restricciones de privacidad

La entrada se rechaza si contiene campos que parezcan tokens, secretos,
contraseñas, credenciales o claves privadas. Las URLs con query, fragmento o
credenciales también se rechazan. Los identificadores de versión deben
transformarse a SHA-256 fuera del archivo antes de preparar la evidencia.

PostgreSQL conserva la evidencia operacional normalizada y el artefacto
preparado debe conservarse adicionalmente en almacenamiento inmutable del
proveedor. CI no sustituye evidencia productiva.
