# ADR 0060 — Router y gestión de estado propios: criterios de salida

## Estado

Aceptado — 2026-07-31.

## Contexto

CobraClaro no usa react-router ni TanStack Router: un router casero de ~66
líneas en `src/app/router.tsx` envuelve la History API, y `src/main.tsx` hace
el code-splitting por ruta con `import()` dinámico. El estado vive en React
Context propio (`src/application/providers/CobraClaroProvider.tsx`), sin
Redux, Zustand ni React Query; el realtime se resuelve con
`src/application/providers/useWorkspaceRealtime.ts`. La aplicación tiene hoy
unas doce rutas y una sola fuente de verdad por workspace, por lo que el
coste de mantener estas piezas propias es menor que el de adoptar el
ecosistema de una librería.

## Decisión

Se mantienen el router y la gestión de estado propios mientras el tamaño lo
justifique. Se declaran criterios de salida explícitos; cualquiera de ellos
obliga a evaluar la migración a una solución de ecosistema:

Router (react-router o TanStack Router):

- se necesitan rutas anidadas con loaders;
- se necesita prefetch de datos por ruta;
- el deep-linking exige search params tipados más allá del `q` actual de
  cartera;
- la aplicación supera las ~25 rutas.

Estado (Zustand, Redux Toolkit o React Query):

- aparecen más de tres fuentes de verdad concurrentes (hoy: workspace,
  organización y suscripción);
- se necesitan devtools o time-travel para depurar flujos de cobranza.

## Consecuencias

- No hay ecosistema de router: ni loaders, ni prefetch, ni middleware de
  navegación; quien los necesite está incurriendo en un criterio de salida,
  no en un hueco que tapar con código ad hoc.
- No hay capa de caché de servidor tipo React Query: cada refetch pasa por
  los gateways del dominio y el realtime refresca el workspace completo con
  debounce.
- Los criterios de salida son verificables en revisión: una ruta anidada con
  loader o una cuarta fuente de verdad en un PR dispara la conversación de
  migración antes de que el código casero crezca en esa dirección.

## Verificación

Revisión de arquitectura por release: conteo de rutas en
`src/app/navigation.tsx` y de fuentes de verdad en los providers bajo
`src/application/providers/`, contrastados con los umbrales de este ADR.
