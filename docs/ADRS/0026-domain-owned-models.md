# ADR 0026: modelos propiedad del dominio

## Estado

Aceptado — 2026-07-27.

## Contexto

`src/types.ts` mezclaba entidades financieras, configuración regional,
identidad y el identificador de la vista activa. Ese catálogo global permitía
que el dominio dependiera accidentalmente de un concepto de navegación y no
dejaba claro quién era propietario de cada contrato.

## Decisión

Los modelos financieros y operativos canónicos viven en
`src/domain/models.ts`. `ViewName`, que solo describe navegación del cliente,
vive en `src/app/view.ts`. Se elimina `src/types.ts` y todos sus consumidores
apuntan al propietario explícito.

La fitness function impide recrear el catálogo global y verifica que el
contrato de navegación no entre en los modelos del dominio.

## Consecuencias

- Dominio, casos de uso, adaptadores y UI comparten un contrato canónico sin
  depender de la capa de navegación.
- Una futura división por agregados puede hacerse dentro de `domain` sin
  mantener compatibilidad con un archivo raíz ambiguo.
- Los modelos continúan siendo estructuras compartidas del núcleo; esta
  decisión no autoriza a los módulos a importarse lateralmente.
