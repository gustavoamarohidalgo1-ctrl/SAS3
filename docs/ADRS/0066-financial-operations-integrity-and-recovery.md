# ADR 0066: Integridad y recuperación de operaciones financieras

## Estado

Aceptado — 2026-08-03.

## Decisión

Los pagos y devoluciones generan asientos de doble partida balanceados mediante
un constraint trigger diferido. Las devoluciones requieren solicitante y
aprobador distintos, MFA para la decisión y un worker que reclama filas con
`FOR UPDATE SKIP LOCKED`; la pasarela recibe el identificador de devolución
como clave idempotente.

Los eventos irrecuperables entran a una DLQ por organización y solo un
administrador con MFA puede solicitar replay o descarte. La conciliación,
contracargos, transiciones de estado y ventanas SLO son datos autoritativos,
protegidos por RLS y visibles en los centros de control conectados.

La cadena SHA-256 de auditoría se ancla cada hora en un servicio HTTPS externo.
El worker exige una referencia verificable y registra el vínculo únicamente si
la secuencia y raíz todavía corresponden a un evento real. Sin credenciales o
servicio externo, el proceso falla de forma observable; un hash guardado en la
misma base no se presenta como evidencia externa.

Los eventos de proveedor se archivan en una tabla particionada conforme a una
política por organización. `legal_hold` bloquea la eliminación y las políticas
se crean automáticamente para organizaciones nuevas.

## Consecuencias

- La activación productiva exige credenciales de pasarela, secretos propios de
  workers y `AUDIT_ANCHOR_URL`/`AUDIT_ANCHOR_TOKEN`.
- Los gates conectados verifican ledger, segregación de funciones, permisos,
  restauración y RPC de recuperación.
- El benchmark de escala incluye salud y SLO financieros; los bundles tienen
  presupuestos más estrictos para JavaScript inicial, chunks y CSS.
