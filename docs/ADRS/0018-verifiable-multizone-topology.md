# ADR 0018: topología multi-zona verificable

**Estado:** aceptado — 2026-07-27

## Contexto

Una columna lógica de región y un diagrama no demuestran que API, datos,
backups y secretos estén realmente distribuidos y protegidos. Tampoco permiten
detectar deriva entre regiones.

## Decisión

- Exigir atestaciones inmutables generadas por el pipeline de infraestructura.
- Requerir dos zonas de API y base de datos por región productiva.
- Verificar balanceo, HA, PITR, cifrado, red privada, secretos regionales y
  residencia de datos.
- Exigir el mismo digest de topología en ambas regiones.
- Considerar la evidencia vencida después de 31 días.
- Integrar el resultado al evaluador agregado de producción.

## Consecuencias

La arquitectura no se declara multi-zona por configuración local ni por
documentación. Hasta que ambas regiones reales presenten evidencia vigente, el
estado productivo permanece `insufficient_evidence`. La atestación comprueba
configuración, mientras que los simulacros DR y las sondas SLO comprueban
comportamiento.
