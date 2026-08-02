# ADR 0016: contratos inmutables para releases sin interrupción

**Estado:** aceptado — 2026-07-27

## Contexto

El esquema monolítico podía crear una instalación limpia, pero no demostraba
que una versión nueva conviviera con código anterior. OpenAPI y los eventos
estaban documentados sin una comparación retrospectiva ejecutable.

## Decisión

- Versionar toda evolución SQL en una cadena ordenada e inmutable.
- Fijar la migración inicial mediante SHA-256.
- Separar migraciones `expand` y `contract`; prohibir operaciones destructivas
  durante expansión y exigir evidencia explícita durante contracción.
- Reconstruir y comparar en CI una base canónica y una base por migraciones.
- Congelar líneas base de OpenAPI y eventos, rechazando cambios incompatibles
  dentro de la misma versión.
- Mantener el monolito modular; estos contratos delimitan sus interfaces sin
  introducir microservicios prematuros.

## Consecuencias

Los cambios incompatibles requieren una nueva versión o varias entregas. El CI
es algo más lento, pero detecta deriva antes de producción. Estos controles son
condición necesaria, no evidencia suficiente de cero downtime: la afirmación
operativa necesita telemetría de un despliegue real bajo tráfico.
