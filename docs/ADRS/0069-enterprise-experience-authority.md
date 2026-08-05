# ADR 0069: autoridad para experiencia y gobierno empresarial

## Estado

Aceptado.

## Decisión

Las preferencias que alteran operación, seguridad, contacto, exportación o
integraciones dejan de ser configuraciones locales. Se persisten por tenant,
solo se escriben mediante RPCs `security definer` y las operaciones sensibles
exigen AAL2 o un aprobador diferente.

Las operaciones masivas se separan en vista previa, envío, aprobación y
ejecución. Un digest liga la aprobación a los objetivos calculados. Las
integraciones guardan referencias de proveedor, Vault y KMS; nunca URLs con
credenciales, bearer tokens o secretos.

La analítica automatizada conserva muestra, supresión, explicación y versión.
Cuando no existe evidencia suficiente, el resultado debe expresarlo.

## Consecuencias

- RLS limita todas las lecturas al tenant y la escritura directa se revoca.
- El runtime local puede demostrar UX, pero no presenta controles productivos.
- SAML, SCIM, webhooks, restauración y archivado requieren infraestructura y
  evidencia externas antes de declararse activos.
- El despliegue empieza con feature flags apagados y permite canary por
  organización.

