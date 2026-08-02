# ADR 0036: ciclo de vida verificable de la API

## Estado

Aceptado — 2026-07-27.

## Contexto

`read-api-v1` publica un contrato compatible y una revisión fechada, pero una
versión regional necesita comunicar su deprecación antes de retirarse. Una
frase en la documentación no garantiza que respuestas exitosas, errores,
sondas y despliegues expongan la misma política.

La cabecera `Deprecation` está estandarizada por
[RFC 9745](https://www.rfc-editor.org/rfc/rfc9745.html) como fecha estructurada.
`Sunset` utiliza una fecha HTTP según
[RFC 8594](https://www.rfc-editor.org/rfc/rfc8594.html).

## Decisión

`READ_API_LIFECYCLE` es la fuente ejecutable para versión mayor, revisión,
estado, introducción y aviso mínimo. La versión actual está `active`, por lo
que no emite `Deprecation`, `Sunset` ni `Link`.

Una transición futura a `deprecated` solo compila y supera los gates si:

- declara `deprecationAt` y `sunsetAt` como instantes UTC;
- conserva al menos 365 días entre ambas fechas;
- no sitúa la deprecación antes de la introducción;
- enlaza documentación HTTPS sin credenciales, query ni fragmento.

Todas las respuestas, incluidos 4xx, 5xx y preflight, exponen revisión, versión
mayor y estado. Durante deprecación añaden `Deprecation: @<unix-seconds>`,
`Sunset: <HTTP-date>` y un `Link` con relación `deprecation`.

OpenAPI replica la política mediante `x-cobraclaro-lifecycle`. El gate compara
cada campo con el runtime, exige los headers en cada respuesta reusable y
mantiene la comprobación de compatibilidad contra la línea base inmutable.
Los probes regionales, carga HTTP y transición blue/green rechazan una
respuesta que omita el estado esperado.

## Consecuencias

- Los integradores pueden automatizar inventario y migración sin interpretar
  texto informal.
- Activar la infraestructura de deprecación no marca falsamente v1 como
  deprecada.
- Una modificación accidental del aviso, estado u OpenAPI falla en CI.
- El retiro físico de v1 continúa requiriendo telemetría real de consumidores,
  una versión sustituta y el cumplimiento completo de la ventana anunciada.
