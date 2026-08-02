# ADR 0006: gateway tributario reemplazable

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

El endpoint inicial `sunat-import` solo comprobaba que existiera un encabezado,
llamaba un proveedor durante la solicitud y devolvía JSON sin validar. Esa
forma era específica de Perú, no aislaba organizaciones y podía introducir
datos externos directamente en el producto.

## Decisión

Las sincronizaciones tributarias son trabajos asíncronos idempotentes. El
paquete regional selecciona un adaptador versionado; sus credenciales viven en
secretos del worker. Todos los adaptadores producen el mismo contrato canónico,
validado por un caso de uso puro compartido.

Los documentos se escriben primero en staging normalizado, sin payload crudo.
Ningún proveedor crea facturas, pagos o saldos. Claim, complete, reintentos,
auditoría y Outbox se ejecutan en PostgreSQL mediante service role.

## Consecuencias

- Reemplazar PSE, OSE o gateway no cambia el núcleo financiero.
- Un proveedor lento o caído no bloquea solicitudes del usuario.
- RLS y claves compuestas conservan aislamiento regional.
- Se requiere operación del gateway canónico y rotación de secretos.
- La promoción de staging a factura es un caso de uso separado y revisable,
  detallado en ADR 0007.
