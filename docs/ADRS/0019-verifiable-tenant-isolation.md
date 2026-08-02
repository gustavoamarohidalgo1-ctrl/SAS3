# ADR 0019: aislamiento multiempresa verificable

**Estado:** aceptado — 2026-07-27

## Contexto

Tener políticas RLS y pruebas locales no demuestra por sí solo que las
identidades, funciones y despliegues reales impidan fugas entre empresas. Una
declaración de “cero incidentes” tampoco detecta controles que nunca fueron
ejercitados.

## Decisión

- Mantener RLS como defensa obligatoria para toda tabla con
  `organization_id`.
- Probar tablas y RPC sensibles con al menos dos organizaciones adversarias.
- Rechazar selectores de tenant controlados por clientes API.
- Revisar explícitamente cada uso privilegiado que pueda omitir RLS.
- Exigir cero accesos y mutaciones financieras cruzadas.
- Registrar evidencia privada, inmutable e idempotente en ambas regiones.
- Exigir el mismo digest de políticas y una antigüedad máxima de 31 días.
- Integrar el resultado al evaluador agregado de producción.

## Consecuencias

Una fuga comprobada o la deriva regional bloquea la preparación productiva con
estado `breached`. La ausencia de una región mantiene
`insufficient_evidence`. Las pruebas de CI validan el mecanismo, pero solo los
artefactos obtenidos con identidades e infraestructura reales constituyen
evidencia productiva.
