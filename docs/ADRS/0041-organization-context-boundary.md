# ADR 0041 — Contexto organizacional fuera del workspace financiero

## Estado

Aceptado — 2026-07-27.

## Contexto

El gateway del workspace consultaba simultáneamente perfil, organización,
paquete regional, cartera, documentos tributarios y movimientos bancarios.
Esto hacía que cualquier cambio de membresía o configuración regional obligara
a modificar un adaptador financiero y dificultaba reutilizar el contexto en
otra aplicación.

## Decisión

- `OrganizationGateway` es dueño de identidad de miembro, nombre empresarial y
  configuración regional.
- `WorkspaceQueryGateway` devuelve exclusivamente vistas operativas y
  financieras.
- El proveedor de aplicación carga Organizaciones, Workspace y Suscripciones
  en paralelo y compone los resultados después de validar que el contexto
  corresponde a la identidad autenticada.
- Los casos de uso financieros reciben explícitamente el contexto
  organizacional para moneda y zona horaria; ya no las obtienen de
  `WorkspaceData`.
- La puerta de módulos exige los nueve dominios declarados en la arquitectura
  2031.

## Consecuencias

Una futura aplicación móvil puede reutilizar el mismo puerto organizacional sin
cargar la cartera. Cambios de paquete regional dejan de afectar el adaptador
financiero. El contexto continúa derivándose mediante RLS; el navegador no
elige `organization_id`.
