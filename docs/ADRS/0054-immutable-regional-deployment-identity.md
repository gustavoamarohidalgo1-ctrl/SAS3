# ADR 0054 — Identidad regional inmutable del deployment

## Estado

Aceptado.

## Contexto

`organizations.data_region` ya estaba restringida por país, pero el mismo
esquema podía ejecutarse en cualquier proyecto. Nada dentro de la base impedía
crear una organización mexicana en un deployment físico destinado a
Sudamérica. Una variable frontend tampoco sería autoridad suficiente.

## Decisión

Cada base regional configura una sola fila en
`private.deployment_identity`. El RPC de configuración:

- serializa configuración y altas de organizaciones con advisory lock;
- rechaza una base que ya contenga organizaciones de otra región;
- es idempotente para la misma identidad y conflictivo para cualquier cambio;
- es ejecutable solo por `service_role`.

La identidad no puede actualizarse ni eliminarse. Un trigger `SECURITY DEFINER`
rechaza altas y cambios regionales incompatibles. La evaluación local se añade
al gate agregado de producción.

El runtime web exige `VITE_DATA_REGION` cuando usa Supabase y compara esa
declaración con el contexto autoritativo recibido. Es una defensa adicional,
no la fuente de verdad.

## Consecuencias

- Un error de provisioning falla antes de almacenar datos del tenant.
- Restaurar una base conserva su identidad y hace visible un destino
  incompatible.
- El traslado entre regiones exige un deployment nuevo y un procedimiento
  explícito; no puede resolverse editando una columna.
- Los fixtures y perfiles de escala pueden permanecer sin identidad para
  ejercitar varios países en una base desechable, pero el readiness productivo
  queda en `insufficient_evidence`.
- La identidad demuestra enforcement lógico local; la residencia física sigue
  requiriendo evidencia del proveedor.
