# ADR 0046 — SDK de cliente neutral al almacenamiento

## Estado

Aceptado — 2026-07-27.

## Contexto

Disponer de APIs HTTP no evita que cada cliente replique manejo de JWT,
idempotencia, sobres, query strings y errores. Un SDK ligado a React,
Supabase Auth o almacenamiento web tampoco sería reutilizable por una
aplicación nativa.

## Decisión

- Publicar un módulo ESM sin dependencias runtime para lectura y comandos.
- Inyectar tanto el proveedor de token como el transporte `fetch`.
- Solicitar el token en cada operación y no persistirlo.
- Exigir que la aplicación entregue `idempotencyKey`; el SDK no la genera.
- Construir payloads mediante listas explícitas para descartar campos laterales.
- No reintentar comandos automáticamente. La cola móvil conserva comando,
  body e identidad y decide su política de conectividad.
- Publicar JavaScript, declaraciones TypeScript, source map, metadata y guía
  dentro del release content-addressed.

## Consecuencias

Web, PWA, React Native u otro cliente compatible con Fetch comparten un
transporte estable sin compartir framework o almacenamiento. La aplicación
móvil continúa siendo responsable de proteger sesión y cola offline. La
ausencia de reintento implícito evita transformar un fallo de red en un segundo
comando con identidad diferente.
