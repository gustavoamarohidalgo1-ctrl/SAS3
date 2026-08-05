# ADR 0070: autoridad para la expansión estratégica

## Estado

Aceptado.

## Decisión

Casos complejos, visitas de campo, relaciones empresariales, estrategias de
tesorería, controles de privacidad, incidentes de seguridad y operación del
producto se consolidan en una autoridad remota por organización. Las tablas
permiten lectura con RLS, revocan escritura directa y sólo cambian mediante
RPCs con validaciones, idempotencia y, cuando corresponde, AAL2 y aprobación
por un segundo actor.

Las integraciones de voz, correo y calendario almacenan únicamente referencias
de proveedor y credenciales administradas. Sus artefactos, calidad y evidencia
son aceptados por un comando exclusivo de servicio. El grafo de relaciones no
persiste las claves de identidad originales: conserva SHA-256 y referencias de
origen revisables.

Los simuladores usan datos históricos y siempre publican `causal: false`. Las
narrativas ejecutivas son plantillas deterministas con fuentes explícitas; los
hallazgos de entidades duplicadas son candidatos idempotentes y nunca fusionan
clientes automáticamente.

## Consecuencias

- Los conectores empiezan en sandbox y los siete feature flags nacen apagados.
- La interfaz local no presenta controles autoritativos ni proveedores activos.
- Legal hold, eDiscovery, tokenización, enmascarado y acceso de alto volumen
  requieren AAL2 y aprobación separada.
- El perfil AAA se persiste por persona y organización, y se aplica en el DOM
  sin alterar permisos ni autoridad del servidor.
- Caos, migraciones de tenant, mantenimiento y comparaciones de release no se
  completan sin una referencia y hash de evidencia aportados por el servicio.
