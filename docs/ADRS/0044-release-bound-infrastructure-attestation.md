# ADR 0044 — Atestación de infraestructura ligada a la release

## Estado

Aceptado — 2026-07-27.

## Contexto

La base de datos ya podía evaluar evidencia multi-zona, pero el pipeline del
proveedor debía construir manualmente sus parámetros. No existía un contrato
ejecutable que rechazara regiones faltantes, zonas duplicadas, controles
incompletos, evidencia caducada, secretos o una observación perteneciente a
otra release.

## Decisión

- `config/infrastructure-contract.json` es la fuente versionada de regiones,
  países, zonas mínimas, controles y vigencia.
- Cada build incorpora una copia con digest SHA-256 al artefacto de release.
- El preparador acepta únicamente observaciones de las regiones exactas,
  evidencia HTTPS en producción, dos zonas distintas de API y datos, y todos
  los controles en estado verdadero.
- El digest de topología combina el contrato, el identificador de release y el
  SHA-256 de su manifiesto. Ambas regiones deben presentar ese mismo valor.
- El artefacto preparado tiene su propio digest y el registrador lo revalida
  antes de llamar al RPC.
- Registrar producción requiere una autorización explícita. Las pruebas no
  crean evidencia productiva.

## Consecuencias

Un plan correcto ya no puede atestar otra versión de la aplicación ni perder
una región silenciosamente. El contrato continúa siendo independiente del
proveedor: sus adaptadores solo deben producir la observación JSON. Este control
prueba integridad y completitud del handoff, pero la veracidad de zonas, PITR,
HA y residencia depende todavía de enlaces preservados generados por el
proveedor real.
