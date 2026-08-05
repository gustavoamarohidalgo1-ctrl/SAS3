# Plataforma de inteligencia operativa

La migración `202608030005_operational_intelligence_platform.sql` convierte
las mejoras avanzadas que antes eran borradores locales en estados y comandos
autoritativos por organización.

## Capacidades

- bandeja unificada alimentada automáticamente por tareas, disputas,
  incidentes, contracargos, aprobaciones y excepciones de conciliación;
- vistas guardadas privadas o compartidas, con filtros JSON acotados;
- backtesting histórico y experimentos A/B con asignación limitada, métrica
  primaria y advertencia explícita de que un backtest no demuestra causalidad;
- registro de modelos champion/challenger, esquema de explicación y monitoreo
  de desempeño/drift; una ventana bloqueada crea trabajo crítico;
- dispositivos confiables por referencia de proveedor, acceso temporal con
  aprobación de otro actor, preferencias remotas y referencias push;
- aprobación contractual y de seguridad para integradores; la base conserva
  referencias administradas, nunca URLs, tokens ni secretos;
- reportes programados, entregas idempotentes, lease, backoff y dead letter;
- retención versionada, calendario fiscal, feature flags con propietario,
  métrica de éxito y fecha de revisión;
- solicitudes de planes de pago y evidencia desde sesiones públicas acotadas;
- presencia por leases breves y evidencia de restore, PITR, failover, chaos,
  carga, accesibilidad y escaneo de seguridad.

## Autoridad y seguridad

Todas las tablas tienen RLS por organización y escritura directa revocada. Las
operaciones sensibles exigen `aal2`; aprobaciones JIT e integradores impiden
que solicitante y aprobador sean la misma identidad. Los comandos públicos del
portal solo pueden invocarse desde la Edge Function con `service_role` después
de resolver una sesión Portal vigente.

`process-platform-automation` se ejecuta cada minuto. Procesa backtests y
reportes con `FOR UPDATE SKIP LOCKED`, recupera leases vencidos, expira accesos
temporales y entrega eventos. `credential_reference` se resuelve únicamente
desde `PLATFORM_DELIVERY_CREDENTIALS`; si falta, el trabajo reintenta y el
endpoint queda degradado sin simular una entrega exitosa.

## Activación

Las capacidades comienzan apagadas mediante `operational_hub_v1`,
`collection_experiments_v1`, `portal_payment_plans_v1`,
`integration_approvals_v1` y `authoritative_preferences_v1`.

Antes de habilitar un proveedor real se requiere aprobación, referencia de
Vault, certificación sandbox y evidencia externa. Los planes del portal
requieren revisión humana antes de convertirse en acuerdos activos.

## Verificación

```bash
DATABASE_URL=postgresql://... npm run test:operational-intelligence-platform
npm run build:edge
npm run test:edge-function-auth
```

La prueba SQL cubre el flujo completo, incluida separación de funciones,
portal, backtest, modelos, reporte, entrega y consola autoritativa.
