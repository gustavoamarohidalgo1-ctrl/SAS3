# Arquitectura inicial

## Estado de este documento

Este es el documento vivo canónico de la arquitectura de CobraClaro: describe
el estado implementado y las fronteras vigentes, y se actualiza con cada
cambio relevante. Los otros dos documentos tienen roles complementarios:

- [ARCHITECTURE_V2.md](ARCHITECTURE_V2.md): decisión de capas vigente
  (dirección de dependencias, persistencia dual y modularización de interfaz).
- [ARCHITECTURE_2031.md](ARCHITECTURE_2031.md): visión de evolución y SLO
  objetivo a 2031; sus valores son metas, no afirmaciones del estado actual.

## Decisión

El frontend usa React, TypeScript y Vite. El modo piloto utiliza un repositorio
local persistente. La capa de producción está preparada para Supabase, que
entrega PostgreSQL, autenticación, almacenamiento y funciones de servidor.

```text
Navegador
   │
   ├── Auth y datos ────────────── Supabase
   │                                ├── PostgreSQL + RLS
   │                                └── Storage
   │
   └── acciones sensibles ─────── Edge Functions
                                    ├── WhatsApp Cloud API
                                    ├── gateways tributarios regionales
                                    └── trabajos programados
```

## Módulos del dominio

- `organizations`: empresa usuaria de CobraClaro.
- `profiles`: miembros, administradores y vendedores.
- `clients`: compradores del distribuidor.
- `invoices`: documentos y saldos por cobrar.
- `payment_promises`: compromisos confirmados.
- `payments`: cobros registrados o conciliados.
- `credit_evaluations`: evidencia de decisiones de crédito.
- `tax_documents_staging`: documentos externos pendientes de revisión humana.
- `message_events`: trazabilidad de mensajes y respuestas.
- `audit_events`: quién modificó información sensible.
- `collection_tasks`: agenda de trabajo de cobradores.
- `invoice_disputes`: incidencias que deben resolverse antes de cobrar.
- `bank_movements`: conciliación bancaria trazable.
- `bank_connections` y `bank_sync_jobs`: adaptadores, leases y reintentos
  reemplazables sin exponer credenciales.
- `payment_links`: accesos temporales al portal del cliente.
- `collection_rules`: secuencias configurables y aprobaciones.
- `subscriptions`: estado comercial del SaaS.
- `strategic_goals`: indicadores y metas de largo plazo.
- `strategic_snapshots`: avance histórico verificable.

`organizations` posee el contexto del miembro y el paquete regional.
`WorkspaceQueryGateway` no transporta identidad, empresa, moneda ni zona
horaria: el composition root carga Organizaciones, Workspace y Suscripciones
en paralelo y valida la identidad antes de combinarlos. El ADR 0041 documenta
la separación y la puerta de arquitectura exige los nueve módulos objetivo.

Todas las tablas operativas llevan `organization_id`. Las políticas RLS del
esquema impiden que una empresa consulte datos de otra.

El módulo `subscriptions` posee catálogo, precios regionales y capacidades.
La interfaz consulta `current_subscription()` sin enviar un identificador de
empresa. Los eventos de una pasarela entran por una función idempotente
reservada al servidor; sus referencias quedan en `private` y cada transición
genera auditoría y Outbox atómicamente. El ADR 0039 documenta esta frontera.
Las capacidades se aplican dentro de PostgreSQL a todas las rutas de escritura:
facturación e importaciones comparten cuota mensual, los miembros respetan el
límite del plan y API/mensajería se habilitan por capacidad. Un bloqueo
transaccional por organización evita exceder cuotas mediante solicitudes
paralelas.

Los pagos se aplican mediante un trigger transaccional: bloquea la factura,
rechaza sobrepagos y actualiza el saldo. Los pagos no deben editarse ni
eliminarse; una corrección futura se implementará mediante contrapartidas.

El workspace productivo no descarga el historial financiero completo.
`portfolio_summary()` calcula indicadores exactos y aislados en PostgreSQL,
mientras React recibe ventanas operativas acotadas. La cartera navega mediante
cursores estables y busca número, cliente o identificador fiscal en el servidor;
no usa `OFFSET` ni filtra solamente lo que el navegador alcanzó a descargar.
Así, presentación y volumen histórico dejan de estar acoplados sin introducir
una proyección eventualmente consistente antes de necesitarla.

Tampoco descarga el directorio completo de clientes. Una ventana inicial
incluye un conjunto base más todos los clientes referenciados por facturas y
documentos tributarios visibles. El directorio y el selector de nueva factura
usan búsqueda keyset de servidor. Deuda, crédito libre y riesgo se agregan
sobre la cartera completa en PostgreSQL.

La primera frontera de integraciones de lectura es `read-api-v1`. La Edge
Function valida JWT o API key, deriva la organización y delega en los mismos
read models autoritativos. Las claves guardan solo hash privado, scopes,
expiración y cuota atómica; pueden rotarse o revocarse sin afectar usuarios. Su
contrato OpenAPI no expone tablas, `organization_id` ni cursores internos. El
frontend puede continuar con el adaptador Supabase mientras los integradores
usan esta API sin duplicar lógica financiera.

La frontera de escritura para clientes oficiales es `command-api-v1`. Web,
PWA y una futura aplicación nativa envían JWT e `Idempotency-Key`, pero la Edge
Function no contiene reglas financieras: delega en los mismos RPC usados por
el adaptador Supabase. Así, RLS, MFA, auditoría y Outbox no dependen del cliente.

La cola de la aplicación nativa se compone con un store cifrado autenticado.
El SDK liga cada ciphertext a una partición de sesión y clave idempotente,
valida estrictamente el comando recuperado y falla antes de HTTP ante cualquier
manipulación. La base binaria y la llave de Keychain/Keystore permanecen como
adaptadores del shell nativo reemplazables; el SDK no almacena secretos ni
elige tecnología de dispositivo. El ADR 0058 registra esta frontera.

## Integración con WhatsApp

El navegador nunca debe llamar directamente a Meta ni guardar el token.

1. Una tarea programada identifica facturas que cumplen una regla.
2. Una función de servidor construye una plantilla aprobada.
3. La función envía el mensaje mediante WhatsApp Cloud API.
4. Meta responde mediante un webhook firmado.
5. El webhook registra entrega, lectura, respuesta o rechazo.
6. Una respuesta ambigua se asigna a una persona; no se modifica una deuda
   automáticamente.

Los proveedores tributarios solo escriben un contrato normalizado en staging.
La creación de cartera exige el RPC idempotente `review_tax_document`, que
resuelve cliente, evita duplicados y conserva procedencia sin dar permisos
directos de escritura financiera al navegador.

Los gateways bancarios siguen la misma frontera asíncrona: solo depositan
movimientos canónicos. Un caso de uso puro sugiere coincidencias y el RPC
`review_bank_movement` reutiliza la autoridad de pagos para confirmar saldo,
movimiento, auditoría y Outbox en una transacción.

Mensajería sigue el mismo principio. El worker depende de un puerto canónico y
selecciona el adaptador mediante `provider_key`; Meta y el contrato HTTP
genérico viven fuera de la orquestación. El webhook normaliza estados y
respuestas antes de persistirlos. El ADR 0040 conserva esta decisión.

## Regla de riesgo inicial

La primera versión debe ser explicable:

- Verde: sin facturas vencidas.
- Ámbar: vencimiento entre 1 y 30 días.
- Rojo: alguna factura supera 30 días o el límite está agotado.

No hace falta IA para esta etapa. Si posteriormente existe un modelo que
recomiende crédito, debe conservar sus entradas, explicación, versión y
aprobación humana.

## Seguridad mínima antes de producción

- Autenticación multifactor TOTP para administradores: Supabase eleva la sesión
  a `aal2` y PostgreSQL la exige en cada mutación sensible, incluso si se omite
  la interfaz.
- RLS habilitado y probado en todas las tablas.
- Secretos solamente en el servidor.
- Cifrado en tránsito y respaldos.
- Registro de acciones financieras.
- Política de privacidad y base legal para tratar teléfonos y deudas.
- Proceso de acceso, rectificación y eliminación de datos.
- Plan de respuesta y notificación de incidentes.

## Etapas sugeridas

### Etapa 1 — piloto (implementada localmente)

Acceso, clientes, facturas, pagos parciales, promesas, importación CSV, riesgo
explicable, métricas y panel persistente.

### Etapa 2 — cobranza (adaptadores implementados; requiere credenciales)

WhatsApp oficial, plantillas, reglas, webhooks y promesas de pago.

### Etapa 3 — operación comercial

Control preventivo de pedidos, límites por vendedor y aprobaciones.

### Etapa 4 — integraciones (lectura y autoservicio implementados)

Gateways tributarios regionales, sistemas contables, conciliación bancaria y
API de lectura versionada. El sandbox usa datos exclusivamente sintéticos y
cuenta con bloqueo SQL contra lecturas autoritativas. Quedan pendientes
publicar el artefacto de documentación y OAuth delegado antes de disponibilidad
general. `/developers/` ya se genera desde OpenAPI y viaja dentro de la release
atestada; no existe una segunda copia manual. La política de ciclo de vida
ya es ejecutable: runtime, OpenAPI y probes comparten estado, revisión y aviso
mínimo de 365 días para cualquier deprecación.

## Diferencia entre listo y configurado

Las Edge Functions pueden desplegarse, pero no deben activarse hasta disponer
de un número de WhatsApp Business aprobado, plantillas autorizadas, webhook
registrado y credenciales de un PSE/OSE. La ausencia de esas credenciales
produce una respuesta controlada y no simula una integración exitosa.

La operación financiera productiva sigue el mismo límite: liquidaciones,
periodos, políticas y circuit breaker son autoritativos en PostgreSQL; firma de
evidencia, KMS/BYOK, tokenización y conectores ERP son fronteras externas HTTPS
que fallan cerrado. El diseño y runbook completos están en
[`FINANCIAL_PRODUCTION_OPERATIONS.md`](FINANCIAL_PRODUCTION_OPERATIONS.md) y la
decisión en el ADR 0067.
