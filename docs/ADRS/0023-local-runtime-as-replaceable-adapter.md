# ADR 0023: runtime local como adaptador reemplazable

**Estado:** aceptado — 2026-07-27

## Contexto

El modo local es útil para el piloto, pero su provider mezclaba semillas,
migración de snapshots, sesión React, read models y coordinación de comandos.
Eso podía convertir la demo en una segunda implementación accidental del
dominio, distinta del runtime autoritativo.

## Decisión

- Aislar semilla y normalización compatible en `localWorkspaceState`.
- Coordinar comandos mediante los casos de uso existentes en
  `createLocalWorkspaceActions`.
- Inyectar reloj, fecha regional e identificadores.
- Mantener `localStorage` y `sessionStorage` únicamente en adaptadores/provider.
- Probar snapshots antiguos, corrupción, permisos y comandos deterministas.
- Mantener en el provider solo estado, persistencia, sesión y composición.

## Consecuencias

El piloto local conserva funcionamiento sin conexión, pero no define reglas
financieras alternativas. Retirar `localStorage`, añadir una app móvil o usar
otro repositorio no requiere reescribir facturación, pagos, promesas ni eventos.
