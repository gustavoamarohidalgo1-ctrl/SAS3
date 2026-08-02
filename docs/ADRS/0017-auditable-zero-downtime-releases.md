# ADR 0017: evidencia auditable de releases sin interrupción

**Estado:** aceptado — 2026-07-27

## Contexto

Los gates de contratos y migraciones prueban compatibilidad estática, pero no
demuestran que una API continúe respondiendo mientras cambia el artefacto ni
que el camino de rollback funcione.

## Decisión

- Ejecutar tráfico continuo antes, durante y después de una transición
  blue/green, canary o rolling.
- Conservar conteos, percentiles, interrupción, smoke, compatibilidad y rollback
  en evidencia privada e inmutable.
- Exigir la misma release y los mismos digests en ambas regiones productivas.
- Separar umbrales de CI/staging de los productivos.
- Evaluar el objetivo semanal con una ventana máxima de ocho días.
- Retener evidencia durante 400 días y probar su restauración.

## Consecuencias

CI puede demostrar que el mecanismo funciona localmente, pero no puede afirmar
disponibilidad productiva. La declaración productiva requiere una sonda externa
de 15 minutos, al menos 1,000 solicitudes por región y evidencia del
orquestador real. El rollback de aplicación nunca autoriza un rollback
destructivo de base de datos.
