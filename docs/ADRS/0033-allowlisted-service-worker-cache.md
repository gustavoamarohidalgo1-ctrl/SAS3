# ADR 0033: caché allowlist del service worker

## Estado

Aceptado — 2026-07-27.

## Contexto

El worker anterior interceptaba todo request `GET` y guardaba la respuesta.
Una página controlada puede originar consultas autenticadas y cross-origin;
persistirlas en Cache Storage ampliaría innecesariamente la superficie de
exposición y podría servir datos obsoletos.

Además, un `sw.js` idéntico entre releases no vuelve a instalarse, dejando un
shell offline antiguo después de retirar sus chunks.

## Decisión

`sw-cache-policy.js` clasifica cada request:

- `immutable`: únicamente `/assets/*` del mismo origen;
- `revalidate`: `/`, icono y webmanifest explícitos;
- `navigation`: network-first con fallback al shell;
- `bypass`: APIs, funciones, cualquier otra ruta, mutaciones y cross-origin.

Solo respuestas exitosas `basic` pueden entrar a Cache Storage. La activación
elimina exclusivamente caches cuyo prefijo pertenece a CobraClaro. El registro
usa `sw.js?release=<VITE_RELEASE_ID>` para instalar y refrescar el shell en cada
release.

## Consecuencias

- Datos financieros y respuestas autenticadas nunca son cacheados por el
  worker.
- Los módulos visitados pueden funcionar offline; un módulo nunca visitado
  devuelve un fallo normal que maneja `CapabilityBoundary`.
- Caches de otras aplicaciones en el mismo origen no se eliminan.
- La política es una función pura con pruebas para navegación, API,
  cross-origin, assets y mutaciones.
