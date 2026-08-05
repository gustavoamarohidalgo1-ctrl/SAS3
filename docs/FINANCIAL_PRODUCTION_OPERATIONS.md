# Operación financiera de producción

La plataforma financiera queda dividida en cinco autoridades: libro mayor,
liquidaciones del proveedor, periodos contables, evidencia y salida contable.
El navegador solo lee o invoca RPC autorizados; ninguna tabla financiera
acepta escritura directa de `authenticated` o `anon`.

## Capacidades implementadas

- Liquidaciones incrementales con totales bruto, comisión, impuesto y neto;
  cada línea se cruza con un intento del proveedor y una diferencia bloquea la
  conciliación.
- Ajustes de comisión, impuesto y diferencia cambiaria que publican asientos de
  partida doble mediante trigger.
- Devoluciones parciales acumulativas: solicitudes pendientes y completadas
  cuentan contra el importe reembolsable; fallidas/rechazadas lo liberan.
- Periodos mensuales con cierre AAL2, permiso granular, ausencia obligatoria de
  excepciones/DLQ y raíz SHA-256 del libro. La reapertura exige otra persona.
- Políticas explicables por operación, rol, moneda, importe, día, horario y
  nivel de autenticación.
- Circuit breaker compartido por checkout, portal, devoluciones, ingesta y
  sondas: abre tras tres fallos, tiene enfriamiento y registra incidentes.
- Contracargos con plazo y evidencia referenciada por SHA-256.
- Exportación CSV contable con mapeo de cuentas e idempotencia. `download`
  conserva el artefacto; cualquier ERP real exige HTTPS y token por tenant.
- Paquetes de auditoría ligados a periodo, raíz del ledger y cadena de eventos.
  La firma debe venir de KMS/servicio externo; nunca se finge localmente.
- Particiones de eventos financieros, archivo de lectura temporal, límites de
  cuota, incidentes, pruebas sintéticas y evidencia de planes de consulta.
- Metadatos para autenticadores WebAuthn/passkeys, riesgo adaptativo de sesión,
  referencias de tokenización, versiones de clave KMS/BYOK y rotación de
  secretos. No se almacena PAN, CVV, llave privada ni token secreto.

## Flujo de liquidación y cierre

1. `process-payment-settlements` obtiene movimientos desde el último
   `settled_at` y llama `ingest_payment_settlement` de forma idempotente.
2. Operaciones revisa diferencias en la consola y ejecuta
   `reconcile_payment_settlement`; comisión/impuesto se contabilizan entonces.
3. Un administrador con AAL2 ejecuta `close_accounting_period`. La base rechaza
   el cierre si hay excepciones o DLQ abiertos y sella el periodo.
4. El periodo cerrado puede producir un CSV ERP o un paquete de evidencia. Los
   workers reclaman con `FOR UPDATE SKIP LOCKED` y una clave inmutable por job.

## Configuración externa

Variables requeridas están documentadas en `.env.example`. La pasarela,
servicio de firma, KMS/BYOK y ERP deben usar endpoints HTTPS y credenciales
reales. Hasta configurarlas, los workers fallan visiblemente y no convierten
una simulación en evidencia. Los secretos de cada worker también se guardan en
Vault como `worker_secret_<nombre>` para `pg_cron`.

## Verificación y respuesta

- `npm run test:financial-invariants`: 2,000 escenarios generativos de partida
  doble/liquidaciones, límites y guardas contra mutaciones SQL.
- `npm run test:financial-production-operations`: circuito completo en una
  base conectada: ingesta, conciliación, topes, políticas, cierre y exportación.
- `npm run test:financial-concurrency`: dos procesos reclaman trabajos a la vez
  y demuestra que `SKIP LOCKED` entrega identificadores distintos; además dos
  devoluciones simultáneas solo pueden consumir una vez el saldo reembolsable.
- `npm run test:performance`: p95 de consola y evidencia SHA-256 del plan.
- `npm run build:edge` y `npm run test:edge-function-auth`: los 29 handlers se
  empaquetan y cada worker conserva autenticación propia.

Ante una pasarela degradada, consultar `provider_circuit_breakers`,
`financial_synthetic_probes` y `financial_incidents`; no forzar el circuito.
Ante una diferencia, resolver la línea o el evento DLQ antes del cierre. Una
firma externa fallida debe reintentarse con una solicitud nueva después de
corregir la credencial; no se sustituye por una firma interna.
