# ADR 0049 — Runtime común endurecido para proveedores externos

## Estado

Aceptado — 2026-07-27.

## Contexto

Banco y tributación tenían catálogos separados, pero duplicaban resolución de
credenciales, `fetch`, timeout y validación HTTP. Esa duplicación permitía que
un adaptador futuro omitiera límites, siguiera redirects o propagara detalles
sensibles. Tampoco existía una prueba de sustitución por composición.

## Decisión

Ambas capacidades usan `createExternalProviderFetcher`, una frontera neutral
que recibe:

- catálogo versionado de adaptadores;
- resolvedor de credenciales por organización;
- transporte HTTP inyectable;
- timeout y presupuesto máximo de respuesta.

El runtime exige HTTPS sin credenciales en la URL, vincula `providerKey` con la
credencial, deshabilita redirects, cancela cuerpos superiores a 2 MiB y
normaliza errores mediante `ExternalProviderError`. Red, 408, 429 y 5xx son
temporales; credenciales, proveedor desconocido, 4xx restante y contrato
inválido son definitivos. Ningún mensaje incluye token, URL ni cuerpo remoto.

Los workers solo reclaman y completan trabajos. No importan transporte,
autorización ni secretos. Los normalizadores canónicos siguen siendo propios
de banco y tributación.

## Consecuencias

Un nuevo proveedor se incorpora mediante composición sin modificar el worker o
el núcleo financiero. Banco y tributación comparten controles operativos, pero
no comparten modelos de dominio. El JSON de secretos actual continúa como
adaptador de despliegue inicial; operar 2,000 organizaciones requerirá inyectar
un resolvedor respaldado por un secret manager y demostrar su rotación.
