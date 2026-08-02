# ADR 0024: code splitting por capacidad con releases atómicos

## Estado

Aceptado — 2026-07-27.

## Contexto

Las pantallas ya pertenecen a carpetas de capacidad, pero una importación
estática todavía las unía al mismo artefacto inicial. Esa forma aumentaba el
costo de arranque y no hacía visible la frontera modular en el resultado del
build.

Separar equipos no exige introducir microfrontends. Estos añadirían
coordinación de contratos, observabilidad y versiones antes de que exista una
necesidad operativa comprobada.

## Decisión

`WorkspaceViews` carga cada pantalla de capacidad mediante `React.lazy` y
`Suspense`. Vite genera manifiesto y artefactos con hash. El gate
`test:feature-chunks` exige:

- 12 entrypoints dinámicos, uno por capacidad registrada;
- un archivo distinto por capacidad;
- máximo 100 KiB sin comprimir para cada entrypoint de capacidad;
- máximo 280 KiB sin comprimir para el entrypoint inicial.

Frontend, API y migraciones continúan formando una versión de producto
atómica. Los chunks pueden almacenarse y cachearse independientemente, pero no
se publican como versiones funcionales independientes. Una extracción futura
requiere propietario, contrato y SLO propios.

## Consecuencias

- El navegador descarga una capacidad cuando se visita por primera vez.
- Un cambio localizado puede conservar intactos los hashes de otros
  artefactos.
- El despliegue debe subir todos los assets antes de publicar el HTML y
  conservar los assets de la versión anterior durante la ventana de rollback.
- Sin conexión solo funcionan capacidades ya cacheadas; el service worker
  devuelve el shell únicamente para navegaciones, nunca para una solicitud de
  JavaScript ausente.
- CI detecta si una importación estática vuelve a incorporar las pantallas al
  núcleo o si un módulo rebasa su presupuesto.
