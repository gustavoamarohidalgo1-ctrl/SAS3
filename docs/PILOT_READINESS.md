# Preparación del piloto

Este documento separa las capacidades autoritativas de las vistas
demostrativas. Un artefacto que compila o un contrato válido no constituye por
sí solo evidencia de que la infraestructura externa esté configurada.

## Capacidades disponibles

| Capacidad | Local | Supabase | Requisito externo |
| --- | --- | --- | --- |
| Autenticación y MFA | Sesión demo | Autoritativa | Proyecto Supabase |
| Clientes y cartera | Demo persistente | Autoritativa y acotada | Migraciones aplicadas |
| Facturas, pagos y promesas | Autoritativa para el runtime | RPC transaccional | Suite SQL aprobada |
| Importación CSV | Disponible | RPC autoritativo | Ninguno |
| Riesgo y resúmenes | Disponible | Read models autoritativos | Ninguno |
| Integración tributaria | No disponible | Worker preparado | Credenciales PSE/OSE |
| Conciliación bancaria | Demo/CSV | Worker preparado | Proveedor y credenciales |
| Tareas y disputas | Persistencia local | Autoritativas, auditadas e idempotentes | Migración aplicada |
| Estrategias | Persistencia local | Autoritativas y materializadas por worker | Cron y secreto del worker |
| Mensajería | Bandeja local | Cola, estados y catálogo aprobado | Cuenta Meta, consentimiento y sincronización de plantillas |
| Portal y pagos | Generación local no pública | Enlace de un uso y sesión acotada | Pasarela para cobrar |
| Analítica de cartera | Snapshot local | Resumen y recuperación atribuible | Ninguno |
| Equipo y privacidad | Persistencia local | Invitaciones Auth, ARCO e incidentes auditados | SMTP de Auth y procedimiento legal |

La interfaz desactiva las acciones sin autoridad externa. Mensajería solo se
habilita con una conexión activa y el envío pasa por una cola verificable. El
portal genera enlaces reales en Supabase, pero su botón de pago permanece
inactivo hasta integrar una pasarela. Nunca debe interpretarse un enlace o un
mensaje en cola como confirmación de pago o entrega.

El alcance visible puede reducirse con `VITE_PILOT_CAPABILITIES`. La
configuración recomendada para validar el núcleo es
`dashboard,portfolio,clients,operations,analytics`. Esta bandera reduce
navegación y rutas disponibles; no concede permisos ni sustituye los
entitlements del servidor.

En configuración productiva la lista debe declararse explícitamente: una
omisión habilitaría accidentalmente toda la superficie incluida en el build.
`check:pilot-config` rechaza listas vacías o capacidades desconocidas. Si
WhatsApp forma parte del piloto, la lista también debe incluir `messages`.

Los snapshots del runtime demo dejan de cargarse después de 30 días y la
interfaz advierte que no admite información personal o financiera real. La
copia vencida no se destruye automáticamente, para evitar pérdida silenciosa y
permitir recuperación manual durante soporte.

## Puertas obligatorias antes de incorporar datos reales

1. Ejecutar migraciones y toda la suite SQL sobre una base desechable.
2. Verificar RLS con usuarios reales de al menos dos organizaciones.
3. Configurar `VITE_RELEASE_ID` con un identificador inmutable.
4. Registrar evidencia real de backups, PITR, restauración y residencia.
5. Activar `PRODUCTION_READINESS_MONITOR_ENABLED`.
6. Configurar alertas y un responsable operativo.
7. Completar un ensayo de rollback y restauración.
8. Revisar consentimiento, privacidad y retención con asesoría local.

La revisión del punto 8 ahora tiene una puerta ejecutable. El checklist y las
fuentes oficiales están en [`LEGAL_READINESS_PERU.md`](LEGAL_READINESS_PERU.md),
la decisión vive en `config/pilot-legal-readiness.json` y
`npm run check:legal-readiness` falla mientras falte una aprobación vigente.

Antes del despliegue, `npm run check:pilot-config` valida de una sola vez el
modo productivo, URLs HTTPS, región, identificador inmutable, secreto del
worker y monitor operativo. Si WhatsApp forma parte del alcance del piloto,
`npm run check:whatsapp-config` añade la verificación del webhook y de las
credenciales del proveedor. Los comandos solo informan nombres de variables;
nunca imprimen secretos.

`npm run check:whatsapp-sandbox` consulta el número de Meta y, si se declaró
`WHATSAPP_WEBHOOK_URL`, verifica su challenge. No envía mensajes salvo que el
operador establezca explícitamente `WHATSAPP_SANDBOX_SEND=true`, un destinatario
sintético y una plantilla aprobada.

La configuración incluye una lista de habilitación responsable y un diagnóstico
acotado de runtime, región, release y conectividad. Sus marcas son
confirmaciones locales del operador: no reemplazan MFA, RLS, restauraciones,
pruebas sandbox ni evidencia del proveedor.

Antes de incorporar datos autorizados:

1. ejecutar `npm run verify:source` y `npm run verify:artifact`;
2. ejecutar `npm run verify:connected` contra una base desechable;
3. ejecutar `npm run test:provider-sandbox`;
4. completar accesibilidad, redimensionamiento y teclado con
   `npm run test:e2e`;
5. simular el flujo sin mensajes, pagos o documentos reales;
6. registrar evidencia externa solo cuando exista en el entorno real.

Los agregadores prepiloto evitan listas manuales divergentes:

- `verify:pilot:local`: configuración, aprobación legal, fuente, E2E,
  accesibilidad, proveedores y artefacto;
- `verify:pilot:connected`: migraciones idempotentes, RLS, suites SQL y E2E
  contra un tenant Supabase desechable;
- `verify:pilot:whatsapp`: configuración y sandbox real de Meta;
- `verify:pilot:continuity`: restauración en una base vacía
  `cobraclaro_restore_*` y contrato de atestación DR;
- `verify:pilot:observability`: contrato de sondas regionales, señal de
  activación del tenant y evaluación agregada de confiabilidad.

Los tres últimos requieren infraestructura o credenciales reales y no se
pueden sustituir por un resultado local simulado.

La bandeja tributaria consulta `tax_document_page_v1` en grupos de veinte. El
RPC deriva la organización desde el JWT, ordena por `created_at/id`, limita cada
página y entrega un cursor estable. `test:tax-document-pagination` comprueba
aislamiento y ausencia de repeticiones entre páginas.

Las capacidades visibles se resuelven en el servidor. El build define el máximo
posible y `organization_capabilities_v1` lo reduce mediante flags globales o por
organización. Para un canary, `config.rolloutPercentage` selecciona
organizaciones de forma determinista; una excepción organizacional explícita
prevalece sobre el porcentaje.

## Integraciones

Los tokens de Meta, bancos y proveedores tributarios pertenecen exclusivamente
a Edge Functions o al broker regional. Ninguno puede usar el prefijo `VITE_`.
La ausencia de credenciales debe producir un error explícito; no se permite
simular una integración exitosa.

El portal público ya consume el secreto del enlace una sola vez, entrega una
sesión revocable de 30 minutos, audita el intercambio, responde `no-store` y
aplica limitación distribuida. Antes de habilitar el cobro requiere:

- documentos almacenados con autorización temporal;
- pasarela con webhooks idempotentes;
- conciliación del pago dentro de la autoridad financiera.

## Evidencia

Los contratos de `config/` declaran requisitos. La evidencia productiva debe
ser emitida por los proveedores y registrada mediante los comandos
`prepare:*`, `verify:*` y `record:*`. Los gates que validan solamente la forma
de un contrato no reemplazan esa atestación.

La suite `npm run test:e2e` cubre los flujos críticos y accesibilidad en
Chromium de escritorio y móvil; CI amplía la matriz a Firefox y WebKit. Las
mutaciones transaccionales se verifican con
`npm run test:collection-operations` y `npm run test:customer-lifecycle`.
El historial paginado por cliente se verifica con
`npm run test:client-activity`.
La operación de privacidad incluye una cola administrativa protegida por AAL2;
el consentimiento de WhatsApp exige fuente y referencia de evidencia, conserva
un evento inmutable y se verifica con `npm run test:customer-lifecycle`.
