# ADR 0067: frontera de operación financiera productiva

- Estado: aceptado
- Fecha: 2026-08-03

## Contexto

El control plane financiero ya aportaba ledger, aprobaciones, devoluciones,
webhooks, conciliación y cadena de auditoría. Producción también necesita
explicar diferencias del proveedor, cerrar periodos, limitar fallos en cascada
y entregar evidencia/contabilidad sin exponer credenciales al navegador.

## Decisión

PostgreSQL conserva la autoridad transaccional y aplica RLS, permisos, AAL2,
separación de funciones e invariantes. Edge Functions solo conectan proveedores
externos mediante contratos normalizados y credenciales por organización. Las
liquidaciones no contabilizan costos hasta estar conciliadas; los periodos
cerrados impiden nuevos asientos; los artefactos se identifican por SHA-256.

La firma, tokenización, WebAuthn y custodia BYOK se delegan a proveedores
especializados y en la base solo quedan referencias/versiones no secretas.
La ausencia de configuración externa es un fallo observable. Circuit breakers,
sondas e incidentes comparten estado autoritativo.

## Consecuencias

Se añaden cuatro workers y sus cron, una consola conectada, exportadores ERP,
archivo particionado y gates SQL/generativos/de planes. Operación debe mantener
seis grupos de credenciales: pasarela, worker, anclaje, firma/KMS, ERP y broker
de secretos. Ningún gate local acredita que un proveedor externo esté
contratado o disponible; esa evidencia se registra mediante certificaciones y
sondas reales.
