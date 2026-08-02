# ADR 0007: promoción tributaria revisable

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

El gateway tributario deposita documentos canónicos en staging, pero esos datos
externos no son todavía cartera autoritativa. Crear facturas automáticamente
haría que un proveedor pudiera alterar saldos, asociar un identificador fiscal
incorrecto o duplicar un documento ya incorporado por otra vía.

## Decisión

Una persona con rol `owner`, `admin` o `collector` debe importar o rechazar cada
documento mediante `review_tax_document`. El RPC:

1. deduplica la orden por organización y clave idempotente;
2. bloquea el documento pendiente;
3. normaliza el identificador fiscal y exige un único cliente activo;
4. valida moneda, número de factura y origen externo;
5. crea factura, procedencia, auditoría y Outbox en una transacción; o
6. conserva un rechazo motivado sin modificar la cartera.

El navegador solo consulta staging bajo RLS y no recibe permisos directos de
escritura. `source_kind`, `source_provider` y `source_external_id` conservan
procedencia en la factura aun cuando la política de retención elimine staging.
La evaluación de presentación es un caso de uso puro, pero PostgreSQL repite
las invariantes porque es la autoridad transaccional.

## Consecuencias

- Un reintento no duplica una factura ni cambia una decisión anterior.
- Dos órdenes concurrentes serializan sobre staging.
- Un documento sin cliente o con número duplicado permanece corregible.
- Los rechazos son explícitos, motivados y observables.
- La bandeja consulta como máximo 100 pendientes; paginación por cursor será
  obligatoria antes de ampliar el piloto.
