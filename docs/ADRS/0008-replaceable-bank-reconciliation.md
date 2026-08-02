# ADR 0008: conciliación bancaria reemplazable

- Estado: aceptado
- Fecha: 2026-07-27

## Contexto

La primera conciliación analizaba CSV en React, generaba identificadores con el
reloj local y llamaba `registerPayment(Math.min(movimiento, saldo))`. El
movimiento no quedaba persistido y un excedente podía desaparecer de la
decisión sin evidencia.

## Decisión

La ingestión bancaria es un trabajo asíncrono idempotente con lease,
reintentos y adaptador versionado. El worker normaliza el contrato compartido y
PostgreSQL conserva cada movimiento por `organization_id`, proveedor y
`external_id`.

El matching es un caso de uso puro y explicable; nunca modifica saldos. La
confirmación humana usa `review_bank_movement`, que bloquea el movimiento y
reutiliza `register_payment` como autoridad financiera. Pago, saldo, promesa,
estado bancario, auditoría y Outbox confirman o revierten juntos.

El runtime local conserva un demo CSV explícitamente no autoritativo. El
runtime Supabase solo consulta movimientos protegidos por RLS y usa RPCs; no
recibe permisos directos de escritura.

## Consecuencias

- Se puede reemplazar un banco o agregador sin cambiar pagos.
- Un movimiento solo alcanza un estado terminal una vez.
- Reintentos no duplican pagos.
- Débitos, excedentes y movimientos ajenos se rechazan.
- Los movimientos ignorados conservan motivo, actor y fecha.
- La asignación de un movimiento entre múltiples facturas queda fuera de v1.
