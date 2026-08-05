# Plataforma de expansión estratégica

La migración `202608030007_strategic_expansion_platform.sql` agrega una capa
autoritativa para gestión avanzada, datos, privacidad, seguridad, operación de
producto y accesibilidad. La consola está disponible en Configuración → General
cuando el runtime conectado expone los cuatro comandos estratégicos.

## Capacidades entregadas

- Expedientes de cobranza compleja, riesgo de promesa, confirmación de saldo y
  conciliación de tres vías, con cronología, responsable, SLA y evidencia.
- Relaciones cliente–empresa con claves SHA-256, confianza, fuentes y revisión;
  programación de visitas con cuadrícula geográfica gruesa y evidencia externa.
- Referencias sandbox para voz, correo y calendario; artefactos redactados para
  transcripción, hilos, compromisos y QR; evaluación multilingüe de claridad,
  tono y cumplimiento con revisión humana.
- Exposición de tesorería multimoneda, compensaciones, garantías, políticas de
  cargos, límites de crédito, confirmación de saldos y three-way match.
- Linaje, frescura, calidad de modelos, consultas en lenguaje natural, resolución
  candidata de duplicados, narrativas con fuentes y simulación de políticas.
- Legal holds, eDiscovery, tokenización, masking dinámico, accesos de alto
  volumen, señales de exfiltración, inventario de vulnerabilidades, salas de
  incidentes y validaciones de políticas.
- Capacidad, turnos, routing por carga y SLO; uso de funciones, feedback,
  configuración por país, mantenimiento, migraciones, caos y comparación de
  releases usando métricas de negocio.
- Preferencias AA, AAA o personalizadas con escala tipográfica, contraste,
  reducción de movimiento, foco reforzado, soporte dislexia y lector de pantalla.

## Garantías

`request_strategic_operation` reclama la clave idempotente antes de mutar, liga
la clave al hash canónico de la solicitud y devuelve el mismo UUID en un replay.
Las estrategias financieras y los controles privados permanecen pendientes
hasta que un actor diferente los aprueba. Los artefactos de proveedores y la
evidencia de producto sólo ingresan con rol de servicio.

`run_strategic_expansion_automation` procesa simulaciones con `SKIP LOCKED`,
detecta correos o teléfonos compartidos sin exponer sus valores y genera una
narrativa diaria a partir de facturas. No fusiona entidades, no publica modelos
ni activa proveedores.

## Activación y límites externos

Los flags `strategic_case_management_v1`,
`unified_voice_email_calendar_v1`, `treasury_strategy_v1`,
`knowledge_graph_v1`, `privacy_security_suite_v1`, `product_operations_v1` y
`accessibility_aaa_v1` se crean apagados. Activarlos no certifica por sí solo
un proveedor: voz, correo, calendario, storage, KMS y eDiscovery requieren sus
credenciales, contratos y evidencia en el entorno autorizado.

## Verificación

```bash
DATABASE_URL=postgres://... npm run test:strategic-expansion-platform
npm run test:tenant-isolation-tables
npm run build:edge
npm run build:pilot
```

La prueba SQL cubre los quince registros, los cuatro comandos, replays,
aprobación dual, automatización repetida, fuentes, causalidad, AAA y RLS entre
dos organizaciones.
