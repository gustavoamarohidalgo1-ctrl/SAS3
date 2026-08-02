# ADR 0005: reloj regional y retención auditable

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

Una fecha obtenida implícitamente en Lima cambia vencimientos, riesgo y
prioridades en el momento incorrecto para México u otros países. Declarar una
región en una columna tampoco ejecuta la retención ni demuestra residencia
física.

## Decisión

El runtime trata país, moneda, locale, zona horaria, etiqueta fiscal, región de
datos y días de retención como un solo contrato validado. El dominio recibe una
fecha `AAAA-MM-DD` explícita para cualquier regla sensible al tiempo.

Los paquetes de país definen combinaciones válidas y PostgreSQL las protege con
claves foráneas compuestas. La retención se ejecuta mediante un worker diario y
una función idempotente con service role, advisory locks, feature flag,
contadores y auditoría inmutable.

Los clientes eliminados se anonimizan después del periodo configurado; sus
facturas y pagos no se destruyen. Los contactos y datos efímeros vencidos sí se
eliminan. La activación global requiere revisión regulatoria.

## Consecuencias

- Las pruebas de dominio son deterministas y no dependen del reloj local.
- Una organización no puede declarar una residencia incompatible con su país.
- Repetir el worker el mismo día no repite eliminaciones ni auditorías.
- La residencia física sigue siendo responsabilidad del aprovisionamiento y la
  infraestructura regional; no se considera probada por el esquema lógico.
