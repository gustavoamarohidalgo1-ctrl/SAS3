# ADR 0030: procedencia de build firmada mediante OIDC

## Estado

Aceptado — 2026-07-27.

## Contexto

El sidecar SHA-256 detecta cambios respecto de una evidencia confiable, pero no
demuestra quién produjo esa evidencia. Guardar una llave de firma de larga
duración en secretos de CI aumentaría el riesgo operativo.

## Decisión

Las ejecuciones de `main` y manuales usan `actions/attest@v4` para generar una
atestación de procedencia SLSA del `release-manifest.json`. El job concede solo:

- `contents: read`;
- `id-token: write`;
- `attestations: write`.

GitHub entrega una identidad OIDC efímera y la atestación queda asociada al
repositorio y workflow. No se configura token, secreto o llave de firma
persistente. El `dist` exacto se conserva 30 días como artefacto del workflow.

Los pull requests y la ejecución programada verifican hashes, pero no publican
atestaciones. La release promocionable procede de `main` o de una ejecución
manual autorizada.

## Consecuencias

- El orquestador verifica primero la atestación del manifiesto y después los
  hashes de todos los archivos declarados.
- Una modificación de `dist` o del manifiesto rompe la cadena verificable.
- En repositorios privados o internos, GitHub puede exigir Enterprise Cloud;
  el job debe fallar en vez de omitir silenciosamente la procedencia.
- La atestación solo existe después de ejecutar el workflow en GitHub; la
  validación local comprueba configuración, no fabrica una firma.
