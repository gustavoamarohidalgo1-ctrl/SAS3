# ADR 0038: portal de desarrolladores generado desde OpenAPI

## Estado

Aceptado — 2026-07-27.

## Contexto

La API tiene contrato, sandbox y portal administrativo, pero una guía escrita
manualmente puede divergir de rutas, scopes, lifecycle o respuestas. Cargar un
renderer JavaScript desde un CDN también agregaría una dependencia externa a
la documentación de seguridad.

## Decisión

Cada build transforma `docs/openapi/read-api-v1.yaml` en:

- `/developers/index.html`: guía navegable, inicio rápido, sandbox, recursos,
  scopes, cuota y lifecycle;
- `/developers/openapi.json`: representación exacta y descargable del contrato.

El portal es HTML y CSS estáticos, sin scripts ni recursos externos. Declara
CSP, política de referrer y no incorpora claves reales. Cada operación obtiene
su ruta, `operationId`, resumen, respuestas y `x-required-scope` directamente
de OpenAPI.

`test:developer-portal` exige igualdad estructural exacta entre YAML y JSON,
presencia de las cuatro operaciones y ausencia de scripts, HTTP inseguro,
selectores de organización, service role y claves con apariencia real. Pruebas
negativas alteran el contrato publicado e inyectan un script.

Los dos archivos entran al manifiesto SHA-256, la atestación de procedencia y
la política `revalidate` de la misma release. El panel de integraciones enlaza
la ruta estable `/developers/`.

## Consecuencias

- El contrato ejecutable y la documentación pública evolucionan juntos.
- No se requiere un runtime ni una cadena de suministro adicional para leer la
  documentación.
- Una release sin portal, con deriva o contenido activo no es promovible.
- El artefacto está listo para publicación, pero su disponibilidad pública
  solo se demuestra cuando se despliega detrás del dominio productivo.
