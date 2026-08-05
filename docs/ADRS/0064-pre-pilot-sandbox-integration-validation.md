# ADR 0064 — Validación de integraciones bancarias y SUNAT contra sandbox antes del piloto

## Estado

Propuesto — 2026-08-02 (pendiente de decisión del equipo).

## Contexto

Los contratos de integración están definidos y probados internamente:
`shared/bank-normalization.ts`, `docs/BANK_PROVIDER_CONTRACT.md` y el
adaptador SUNAT en `supabase/functions` tienen dobles y fixtures. Pero la
integración real depende de credenciales externas (bancos, PSE/OSE de SUNAT,
WhatsApp Business de Meta), y el propio `ARCHITECTURE.md` distingue "listo" de
"configurado": sin credenciales, las Edge Functions responden de forma
controlada sin simular una integración exitosa. Un piloto que descubre el
primer fallo de conciliación contra un banco real ya está en producción.

## Decisión

Se exige como gate pre-piloto una checklist de validación contra el sandbox
real de cada proveedor, ejecutada con credenciales de prueba del proveedor y
documentada como evidencia:

- **Conciliación bancaria**: movimientos del sandbox normalizados al contrato
  canónico, sugerencia de coincidencia y confirmación vía
  `review_bank_movement` con saldo, auditoría y Outbox.
- **SUNAT (PSE/OSE)**: emisión y consulta de documentos en ambiente de pruebas
  hasta `tax_documents_staging`, con promoción mediante `review_tax_document`.
- **WhatsApp (Meta)**: plantilla aprobada, envío desde el sandbox de Cloud API
  y webhook firmado registrando entrega y respuesta.

Cada ítem produce evidencia archivada (fecha, ambiente, identificadores de
transacción de prueba, resultado). Un proveedor sin sandbox disponible o sin
credenciales queda fuera del alcance del piloto de forma explícita, no
implícita.

## Consecuencias

- el piloto no depende de integraciones nunca ejercidas de extremo a extremo;
- los fallos de contrato del proveedor se descubren en sandbox, no con datos
  de clientes;
- la evidencia queda disponible para auditoría y para la incorporación de
  futuros proveedores bajo el mismo criterio;
- los proveedores sin validar no bloquean el piloto: se excluyen
  declaradamente del alcance.

## Verificación

- La checklist completada se archiva junto a la evidencia de release y
  `scripts/check-production-readiness.sh` exige su existencia antes de marcar
  el piloto como listo.
