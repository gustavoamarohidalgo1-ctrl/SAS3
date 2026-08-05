# ADR 0063 — Alcance de gobernanza para el piloto

## Estado

Propuesto — 2026-08-02 (pendiente de decisión del equipo).

## Contexto

El repositorio acumula gates de nivel financiero maduro: sondas SLO
regionales, drills de recuperación ante desastres, atestaciones de
infraestructura ligadas a release y un gate de escala de 2,000 organizaciones.
Ejecutar todo ese aparato antes del piloto retrasa la validación de negocio;
eliminarlo destruye evidencia ya construida. Hace falta clasificar qué
gobernanza es condición del piloto y cuál se reactiva después.

## Decisión

La gobernanza se clasifica en dos tiers:

- **No negociables incluso en piloto**: aislamiento RLS de tenants probado con
  dos organizaciones, idempotencia de comandos financieros, RPCs autoritativos
  como única vía de mutación, auditoría y Outbox transaccionales, paridad de
  contratos (SDK, OpenAPI, eventos) y la política de migraciones
  expand-and-contract.
- **Diferibles post-piloto**: sondas SLO regionales cada 15 minutos, drills DR
  mensuales, gate de escala de 2,000 organizaciones y atestaciones de
  infraestructura ligadas a release.

Los elementos diferidos se desactivan como gate de merge/release, no se
borran: su configuración y scripts permanecen en el repositorio con una fecha
o condición de reactivación registrada.

## Consecuencias

- el piloto conserva intactas las garantías financieras y de aislamiento que
  definen al producto;
- el equipo no mantiene evidencia operativa (SLO, DR, escala) para una escala
  que aún no existe;
- reactivar un gate diferido es un cambio de configuración auditable, no una
  reconstrucción;
- queda explícito que "diferido" no significa "eliminado": cualquier extensión
  del piloto a más organizaciones exige revisar este ADR.

## Verificación

- `scripts/check-production-readiness.sh` y los workflows de CI distinguen los
  dos tiers: los gates no negociables bloquean el release del piloto; los
  diferidos quedan documentados como omitidos con referencia a este ADR.
