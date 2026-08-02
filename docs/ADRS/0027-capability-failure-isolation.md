# ADR 0027: aislamiento de fallos por capacidad

## Estado

Aceptado — 2026-07-27.

## Contexto

El code splitting reduce el artefacto inicial, pero convierte cada navegación
en una descarga susceptible a fallos de red, caché o publicación. Un error no
controlado dentro de una pantalla también podía desmontar todo el workspace.

## Decisión

Cada vista lazy se ejecuta dentro de `CapabilityBoundary`, identificado por la
capacidad activa. El boundary:

- conserva el shell, la navegación y la sesión si falla una pantalla;
- ofrece una recuperación explícita mediante recarga;
- se reinicia al navegar a otra capacidad gracias a una clave por vista;
- emite `cobraclaro:capability-error` con únicamente el identificador de la
  capacidad, sin datos de cliente ni detalles del error.

`Suspense` continúa resolviendo el estado normal de carga. El error boundary
resuelve exclusivamente el estado de fallo.

## Consecuencias

- Una capacidad defectuosa no inutiliza el resto del frontend.
- El bridge autenticado entrega el evento al plano de logs; hasta conectar el
  sink y sus alertas, el evento no constituye evidencia SLO.
- Reintentar recarga la aplicación porque React conserva una promesa de import
  dinámico rechazada durante la vida de la página.
- La estrategia no sustituye la publicación atómica ni la retención de chunks
  anteriores descritas en `DEPLOYMENT.md`.
