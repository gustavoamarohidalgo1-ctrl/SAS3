# ADR 0048 — Certificación conductual del almacenamiento offline

## Estado

Aceptado — 2026-07-27.

## Contexto

Definir `OfflineCommandStore` no prueba que los adaptadores de iOS, Android o
web respeten su semántica. Una implementación puede compilar y aun así perder
un compare-and-set, compartir datos entre sesiones o permitir que la app y un
worker ejecuten la misma cola simultáneamente.

## Decisión

Publicar un kit neutral en `@cobraclaro/client-sdk/conformance`, separado del
bundle de producción. Recibe dos handles sobre el mismo almacenamiento de
prueba y ejecuta siete garantías:

1. una sola inserción gana una carrera;
2. ambos handles observan los cambios sin filtrar otra partición;
3. las lecturas no exponen referencias mutables;
4. `replace` actualiza existentes y no crea ausentes;
5. solo un proceso adquiere un `flush` por partición;
6. una excepción libera la exclusión;
7. una eliminación es visible desde ambos handles.

El kit usa un namespace proporcionado explícitamente, limita esperas y devuelve
un informe estructurado. El gate del SDK prueba tanto un adaptador correcto
como implementaciones deliberadamente defectuosas.

## Consecuencias

Cada plataforma puede sustituir SQLite, Realm u otro proveedor sin cambiar la
cola, siempre que supere el mismo contrato. La prueba conductual no demuestra
cifrado físico, protección de claves, fencing de un lease expirado ni
durabilidad ante cierre forzado; esas evidencias siguen siendo obligatorias en
la pipeline nativa.
