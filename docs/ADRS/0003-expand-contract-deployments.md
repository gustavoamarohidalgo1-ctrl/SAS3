# ADR 0003: despliegues expandir–migrar–contraer

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

El frontend, las funciones y PostgreSQL no cambian de versión exactamente al
mismo tiempo. Una migración destructiva puede interrumpir solicitudes todavía
atendidas por la versión anterior.

## Decisión

Todo cambio incompatible de datos se divide en expansión compatible, migración
idempotente, cambio gradual con feature flag y contracción posterior. Los
eventos conservan compatibilidad por versión y la reversión de aplicación nunca
depende de borrar datos nuevos.

## Consecuencias

Algunos cambios requieren más de una entrega y almacenamiento temporal
duplicado. A cambio, el sistema puede desplegar semanalmente sin coordinar una
pausa global ni ejecutar rollbacks destructivos.
