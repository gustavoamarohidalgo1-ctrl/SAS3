# CobraClaro

MVP piloto de control de crédito y cobranza para distribuidores peruanos.
Funciona localmente con persistencia en el navegador y dispone de un esquema
Supabase y funciones de servidor para el despliegue conectado.
Contribuir: ver [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Incluido

- Dashboard de cartera y antigüedad de saldos.
- Semáforo preventivo para aprobar nuevos pedidos.
- Gestión y búsqueda de facturas.
- Registro autoritativo de pagos y cancelación protegida de facturas.
- Alta, edición, archivo, preferencias de contacto y riesgo de clientes.
- Historial paginado e indexado por cliente, con semántica temporal explícita
  y sin exponer cuerpos de mensajes ni notas.
- Centro de mensajes con estados reales y plantillas cuando Meta está conectado.
- Formulario para registrar nuevas facturas.
- Runtime local para demostración y runtime productivo con Supabase Auth.
- Importación CSV con validación, duplicados y worker con progreso para lotes
  grandes.
- Pagos parciales, medios de pago, referencias y saldo restante.
- Promesas de pago con fecha, monto y seguimiento.
- Evaluación explicable de pedidos y registro de decisiones.
- Indicadores calculados desde facturas y pagos.
- Diseño adaptable a escritorio, tablet y móvil.
- Esquema PostgreSQL con aislamiento por empresa.
- Edge Functions para WhatsApp, webhook de Meta y adaptador SUNAT/PSE.
- Pruebas del motor de riesgo y de importación.
- Centro operativo con tareas y promesas incumplidas.
- Conciliación de extractos bancarios por importe y referencia.
- Centro comercial con pedidos aprobables, responsables, búsqueda global,
  alertas, métricas, auditoría y conciliación asistida.
- Runbook de trabajadores y recuperación en
  [`docs/COMMERCIAL_OPERATIONS.md`](docs/COMMERCIAL_OPERATIONS.md).
- PDFs privados solicitables y borradores de plantillas con variables.
- Enlaces de un solo uso y sesiones cortas para el portal de autoservicio.
- Gestión de disputas con categoría, importe, vencimiento y resolución.
- Constructor persistente y worker justo, exclusivo y auditable de cobranza.
- Panel de retorno económico con recuperación atribuible.
- Panel de activación del piloto con conteos diarios por evento, alimentado
  por telemetría sin PII (`npm run test:activation-funnel`).
- Resumen semanal autoritativo por zona horaria y bandeja diaria accionable.
- Invitaciones por Auth, roles y cola AAL2 para derechos ARCO e incidentes.
- Consentimiento de WhatsApp inmutable, idempotente y respaldado por evidencia.
- Planes de suscripción preparados en el modelo.
- PWA instalable con soporte básico sin conexión.
- Kernel móvil con sesiones regionales y colas aisladas por cuenta.
- Adaptadores Apple compilables para Keychain, AES-GCM, SQLite WAL y fencing.
- Base Android con Keystore AES-GCM, SQLite WAL, partición por cuenta y fencing.
- API de lectura con JWT/API keys y API de comandos JWT para clientes oficiales.
- Panel administrativo para crear, rotar y revocar credenciales de integrador.
- Analítica regional interna con cohortes, supresión y redondeo de privacidad.
- Aprovisionamiento interno que enruta tenants al proyecto regional por país.

En desarrollo, `VITE_APP_MODE=demo` usa datos demostrativos aislados en
`localStorage`. En producción, `VITE_APP_MODE=production` falla cerrado si
faltan Supabase, región física o un `VITE_RELEASE_ID` inmutable; nunca degrada
silenciosamente al demo.

El piloto es Peru-first: Perú es el único país habilitado en `country_packs`
y la activación de CO, EC, CL y MX queda condicionada al aprovisionamiento
regional ([`docs/REGIONAL_PLACEMENT.md`](docs/REGIONAL_PLACEMENT.md) y
[`docs/ORGANIZATION_PROVISIONING.md`](docs/ORGANIZATION_PROVISIONING.md)).

El modo demo muestra una advertencia permanente, deja de cargar snapshots con
más de 30 días y no debe utilizarse con información real. Para un piloto
acotado, `VITE_PILOT_CAPABILITIES` acepta una lista separada por comas; por
ejemplo `dashboard,portfolio,clients,operations,analytics`. Configuración
permanece accesible aunque no se incluya en la lista.

La mensajería envía únicamente con conexión, consentimiento y plantillas
aprobadas sincronizadas. El portal intercambia una vez el secreto del enlace
por una sesión revocable de 30 minutos, con cuota distribuida; el
cobro permanece deshabilitado hasta conectar una pasarela con webhooks
idempotentes. La matriz exacta y las puertas del piloto están en
[`docs/PILOT_READINESS.md`](docs/PILOT_READINESS.md).

## Ejecutar

```bash
npm install
npm run dev
```

La aplicación estará disponible normalmente en `http://localhost:5173`.

## Validar

```bash
npm run verify:source
npm run test:e2e
npm run verify:artifact
npm run test:reproducible-build
npm run test:provider-sandbox
npm run test:visual-resilience
npm run test:browser-security
npm run check:pilot-config
# Si WhatsApp forma parte del piloto:
npm run check:whatsapp-config
npm audit signatures
npm run test:mobile:apple
# Con una base desechable y Supabase conectado:
npm run verify:connected
npm run test:e2e:supabase
```

`verify:source` agrupa las puertas de código: lint, cobertura con ratchet,
contratos y políticas de migración. `verify:artifact` valida el paquete
generado: build, SBOM, manifiesto firmado y topología. `verify:connected`
requiere una base desechable y se divide en `verify:connected:core` (gates
bloqueantes) y `verify:connected:extended` (evidencia informational durante
el piloto). El detalle comando por comando está en
[`docs/VERIFYING.md`](docs/VERIFYING.md).

## Estructura

```text
src/
  app/               Router y configuración central de navegación
  application/       Providers y coordinación de casos de uso
  domain/            Modelos, riesgo, cálculos y contratos independientes
  modules/           Capacidades y casos de uso por dominio
  infrastructure/    Adaptadores de persistencia y Supabase
  services/          CSV y cliente opcional de Supabase
  features/dashboard Panel y control preventivo
  features/invoicing Cartera, tabla y flujos de facturación
  features/clients   Vista de clientes
  features/messaging Vista de conversaciones
  features/settings  Configuración del espacio
  features/operations Agenda operativa y disputas
  features/portal     Portal de autoservicio del cliente
  features/automation Estrategias de cobranza
  features/analytics  Retorno y métricas de la organización
  features/workspace Composición y shell del espacio autenticado
  shared/            Utilidades sin reglas de negocio
  App.tsx            Composición raíz y router
  styles.css         Sistema visual responsive
mobile/apple/        Adaptadores Swift de seguridad offline
supabase/
  schema.sql         Modelo, integridad, roles y RLS
  migrations/        Cadena inmutable de cambios expand–contract
  functions/         WhatsApp, portal, webhook y SUNAT/PSE
                     Workers de automatización, mensajes y Outbox
  tests/             Aislamiento multiempresa e idempotencia SQL
docs/
  ARCHITECTURE.md    Camino recomendado hacia producción
  ARCHITECTURE_V2.md Capas, dependencias y reglas de evolución
  ARCHITECTURE_2031.md SLO, módulos y hoja de ruta técnica
  DOMAIN_EVENTS.md   Contratos de integración versionados
  INTEGRATION_PORTAL.md Operación segura del portal de integradores
  COMMAND_API_V1.md Comandos idempotentes para web y móvil
  CLIENT_SDK.md      SDK neutral a framework y almacenamiento
  OBSERVABILITY.md   Evidencia regional, presupuesto de error y runbook
  REGIONAL_PROBES.md Runners externos y recolección de las 40 series SLI
  PRODUCTION_READINESS.md Estado agregado de SLO, DR y releases
  INFRASTRUCTURE_READINESS.md Evidencia regional multi-zona
  INFRASTRUCTURE_ATTESTATION.md Handoff verificable desde el proveedor
  DR_ATTESTATION.md Handoff regional de PITR/failover ligado a la release
  REGIONAL_PLACEMENT.md Identidad física y rechazo de colocación cruzada
  ORGANIZATION_PROVISIONING.md Alta regional idempotente y transaccional
  TENANT_ISOLATION.md Evidencia regional verificable de cero fugas
  REGIONAL_ANALYTICS.md Analítica agregada con supresión y redondeo
  OPERATIONS.md      SLO, alertas y simulacros de recuperación
  PILOT_GATES.md     Gates de CI blocking/informational durante el piloto
  PILOT_EVIDENCE_ACTIVATION.md Activación de variables, secretos y runners de evidencia
  DATA_MODEL.md      Modelo de datos generado desde las migraciones
  VERIFYING.md       Puertas de código, artefacto y evidencia conectada
  DEPLOYMENT.md      Entregas expandir–migrar–contraer
  RELEASE_EVIDENCE.md Medición de releases y rollback bajo tráfico
  ADRS/              Decisiones de arquitectura y sus consecuencias
  VISION_2031.md     Meta oficial, indicadores e hitos
```

Los contratos ejecutables de HTTP y eventos viven respectivamente en
`docs/openapi/` y `contracts/`, ambos con líneas base inmutables.

La sección **Meta 2031** de la aplicación permite actualizar localmente los
indicadores y marcar hitos. Sus definiciones oficiales están en
`docs/VISION_2031.md`.

La PWA se registra únicamente en compilaciones de producción. Para probar su
instalación usa `npm run build` y sirve la carpeta `dist` mediante HTTPS o
localhost.

Los builds de release establecen `VITE_RELEASE_ID` con el identificador
inmutable del artefacto. Esta variable es pública y se utiliza únicamente para
agrupar telemetría operativa; no debe contener secretos ni datos de clientes.
El navegador reporta únicamente errores por capacidad y Web Vitals
CLS/INP/LCP autenticados, con contrato y cuota; no envía texto ni PII.

## Próxima etapa

`npm run bootstrap:pilot` orquesta de forma idempotente los prerrequisitos
automatizables (`.env`, configuración del piloto y, con `DATABASE_URL`, las
migraciones; `--verify-db` ejecuta además la prueba de aislamiento RLS) y
muestra el checklist de los pasos manuales restantes:

1. Crear un proyecto Supabase y ejecutar `supabase/schema.sql`.
2. Configurar URL y anon key usando `.env.example`.
3. Crear usuarios en Supabase Auth y sus perfiles/organizaciones.
4. Ejecutar `npm run test:db` en una instancia desechable equivalente.
5. Configurar las cuentas oficiales de Meta y un proveedor PSE/OSE.
6. Sincronizar en `message_templates` las plantillas aprobadas por Meta,
   registrar webhooks y secretos de Edge Functions.
7. Ejecutar un piloto con información autorizada de una empresa.

No deben colocarse secretos de Meta, SUNAT o Supabase en variables cuyo nombre
empiece con `VITE_`: esas variables llegan al navegador. Los tokens privados
deben permanecer en funciones de servidor.

## Formato CSV

```csv
ruc,factura,monto,emision,vencimiento
20518476321,F001-00901,1750,2026-07-27,2026-08-26
```

El importador rechaza RUC inexistentes y fechas con otro formato, y omite
facturas cuyo número ya se encuentre registrado.
