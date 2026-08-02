# ADR 0051 — Atestación de credenciales ligada a la release

## Estado

Aceptado — 2026-07-27.

## Contexto

Tener un cliente de broker no demuestra que producción mantenga secretos en la
región correcta, revoque versiones anteriores o niegue accesos cruzados.
Capturas manuales tampoco prueban qué release estaba desplegada y pueden
filtrar nombres o tokens.

## Decisión

Cada release incluye un contrato content-addressed para credenciales de
proveedores. La pipeline regional entrega una observación de banco y
tributación por región con controles booleanos, tiempos, proveedores y hashes
de versiones. El preparador:

- exige las dos regiones en producción;
- vincula contrato, release y manifiesto;
- comprueba cambio, antigüedad, vigencia y revocación;
- exige pruebas negativas entre organizaciones y regiones;
- rechaza campos sensibles y URLs con parámetros;
- canonicaliza el contenido y calcula un digest contra alteraciones.

CI valida el contrato y escenarios adversariales, pero no genera evidencia
productiva sintética.

## Consecuencias

Una declaración de rotación queda verificablemente asociada al binario
desplegado sin almacenar el secreto ni el identificador de versión en claro.
El artefacto preparado aún debe conservarse en almacenamiento inmutable del
proveedor y someterse a la política de retención operativa.
