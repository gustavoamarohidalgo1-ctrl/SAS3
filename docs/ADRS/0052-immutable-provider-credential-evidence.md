# ADR 0052 — Evidencia inmutable de credenciales en PostgreSQL

## Estado

Aceptado — 2026-07-27.

## Contexto

Una atestación validada puede perderse, sobrescribirse o quedar separada del
estado de preparación productiva. Guardar el JSON completo aumentaría el riesgo
de persistir secretos o campos añadidos por un proveedor.

## Decisión

Persistir una fila privada por región usando columnas explícitas:

- identidad de atestación y digest ligado a release;
- proveedores de broker, KMS e identidad workload;
- seis controles de aislamiento, revocación y redacción;
- hashes anterior/activo y tiempos para banco y tributación;
- URL de evidencia y fecha observada.

No se guarda payload JSON, organización, token ni nombre de versión. Un RPC
`security definer` de acceso exclusivo a `service_role` implementa inserción
idempotente y rechaza conflictos. Un trigger bloquea actualización y borrado,
salvo el RPC de retención de siete años.

`evaluate_provider_credential_readiness` exige las regiones requeridas, un
digest consistente y todos los controles. Su resultado forma parte de
`evaluate_production_reliability`, por lo que una release no puede declararse
lista sin evidencia reciente.

## Consecuencias

La preparación productiva queda fail-closed y la evidencia sobrevive a backup
y restauración. El artefacto completo continúa en almacenamiento inmutable del
proveedor; PostgreSQL conserva la proyección mínima necesaria para evaluación y
auditoría.
