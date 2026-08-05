# Capacidades avanzadas

La nueva ola se organiza en seis centros. Este documento distingue lo que se
ejecuta en el navegador, lo que usa un contrato autoritativo existente y lo que
requiere configurar un proveedor. La interfaz no debe presentar una integración
externa como activa mientras ese contrato no esté disponible.

## Control financiero

- Distribución de pagos, ajustes, reversos y aprobaciones: cálculo, expediente y
  estado persistente listos; la aplicación contable definitiva requiere un
  comando autoritativo del backend.
- Promesas: calendario conectado al workspace.
- Evidencia: metadatos y retiro local listos; carga privada requiere storage.
- Importación reversible: vista previa y estado de lote listos; el rollback de
  un lote aplicado exige un comando transaccional.
- Conciliación: reglas reutilizables y confianza visibles.

## Cobranza e inteligencia

- Kanban, SLA y agenda convergen en una bandeja autoritativa alimentada por
  tareas, disputas, incidentes, contracargos, aprobaciones y conciliación.
- La presencia conectada usa leases autoritativos de 90 segundos; Realtime
  reduce la latencia visual, pero no es la autoridad de expiración.
- Backtests y experimentos controlados conservan hipótesis, variantes, métrica
  y asignación. Los resultados históricos se etiquetan como no causales.

## Clientes

- Bandeja omnicanal, límites de frecuencia, horarios, fatiga, disputas y
  vulnerabilidad tienen política autoritativa. La entrega depende del proveedor configurado.
- Portal, documentos, disputas, promesas y enlaces seguros usan los comandos
  existentes cuando el runtime es Supabase.
- Encuestas y estados de cuenta están disponibles en el navegador.

## Seguridad y plataforma

- Supabase revoca realmente las demás sesiones mediante `scope: others`.
- Passkeys y dispositivos confiables conservan referencias del proveedor y
  exigen AAL2; el material WebAuthn permanece en el proveedor de identidad.
- Privacidad usa el flujo autoritativo existente. Retención por categoría ya
  tiene versiones, base legal, revisión y activación separada en servidor.
- Web Push comprueba permiso, service worker y suscripción; VAPID y el endpoint
  de registro siguen siendo responsabilidad del proveedor.
- Webhooks, flags, preferencias, reportes y evidencia de continuidad cuentan
  con persistencia remota. Las entregas externas requieren una referencia de
  credencial aprobada y fallan cerrado si el proveedor no está configurado.
- SAML/OIDC, SCIM, acceso condicional, clasificación, exportaciones con marca
  de agua, extensiones y webhooks sandbox están gobernados por la plataforma
  descrita en [`ENTERPRISE_EVOLUTION_PLATFORM.md`](ENTERPRISE_EVOLUTION_PLATFORM.md).
- Casos complejos, campo, voz/correo/calendario, tesorería, grafo, privacidad,
  SecOps, capacidad, operación de producto y AAA usan la autoridad descrita en
  [`STRATEGIC_EXPANSION_PLATFORM.md`](STRATEGIC_EXPANSION_PLATFORM.md). Los
  conectores permanecen en sandbox hasta recibir evidencia del proveedor.
- Activación verificable, aprobaciones unificadas, alertas, políticas visuales,
  forecast, campo offline, modelos, marketplace, país, rentabilidad y auditoría
  AAA continua usan [`NEXT_EVOLUTION_CONTROL_PLANE.md`](NEXT_EVOLUTION_CONTROL_PLANE.md).

## Evidencia automática

TypeScript, ESLint, cobertura, fitness functions, chunks, CSP, pruebas E2E en
escritorio/móvil, WCAG, teclado, texto al 200% y regresión visual protegen estas
superficies.
