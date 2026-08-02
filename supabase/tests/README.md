# Pruebas de base de datos

`rls_isolation.sql` crea dos organizaciones dentro de una transacción y
demuestra:

- una organización solo puede leer sus facturas;
- el resumen financiero exacto solo agrega la organización autenticada;
- la búsqueda paginada no encuentra clientes de otra organización;
- el directorio calcula deuda/riesgo completos y la ventana referenciada
  rechaza IDs o identificaciones fiscales de otra organización;
- una actualización o inserción cruzada es rechazada;
- el navegador no puede insertar pagos directamente;
- `register_payment` rechaza facturas ajenas;
- los RPCs de factura, pago, promesa, evaluación e importación rechazan cruces;
- repetir una clave idempotente conserva un solo resultado por operación;
- CLP rechaza fracciones y las relaciones financieras rechazan otra moneda;
- la evaluación de crédito ignora decisiones del cliente y se calcula en el
  servidor con la cartera autoritativa;
- país, moneda, zona horaria y residencia deben pertenecer al mismo paquete;
- los feature flags globales y por organización conservan aislamiento RLS;
- la retención anonimiza PII, conserva el núcleo financiero y es idempotente
  por organización, versión y fecha;
- la sincronización tributaria deduplica solicitudes, usa un solo lease,
  normaliza en staging, emite eventos y respeta backoff;
- la promoción tributaria requiere revisión, resuelve identificadores fiscales
  normalizados, conserva procedencia y bloquea documentos sin cliente,
  duplicados, claves reutilizadas y cruces entre organizaciones;
- la sincronización bancaria usa lease, deduplica por proveedor y respeta
  backoff;
- la conciliación bancaria bloquea escritura directa, débitos, excedentes,
  cambios de decisión y cruces entre organizaciones; pago y movimiento quedan
  enlazados exactamente una vez;
- cada mutación confirma sus datos, Outbox y auditoría conjuntamente.
- dos workers no pueden reclamar el mismo mensaje de WhatsApp.
- el dispatcher no duplica entregas ni métricas al repetirse;
- un consumidor fallido respeta backoff y aparece en la salud operativa.

La prueba siempre termina con `ROLLBACK`. Para ejecutarla sobre una base local
que ya tenga aplicado `supabase/schema.sql`:

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  npm run test:db
```

No debe ejecutarse contra producción: aunque revierte sus datos, está diseñada
como prueba de integración para una instancia desechable.

`bootstrap.sql` reproduce los roles mínimos de Supabase en PostgreSQL limpio.
`restore_fixture.sql` crea evidencia financiera persistente y
`restore_verification.sql` valida la copia restaurada. El orquestador seguro es
`npm run test:restore`.

`slo_observability.sql` comprueba que cinco países producen una evaluación
saludable, que errores/latencia consumen el presupuesto, que una identidad de
ventana es idempotente y que evidencia privada e inmutable solo queda
disponible para `service_role`. Se ejecuta con `npm run test:slo`.

`dr_readiness.sql` valida RTO/RPO calculados, cobertura de las dos regiones,
requisitos reforzados para producción, precedencia de la evidencia más reciente,
idempotencia, privacidad, inmutabilidad y retención. Se ejecuta con
`npm run test:dr`; sus datos son sintéticos y no demuestran PITR productivo.

`tenant_isolation_readiness.sql` valida evidencia en dos regiones, deriva,
brechas, retención y la huella autoritativa de políticas/privilegios. El arnés
HTTP complementario se prueba con `npm run test:regional-tenant-isolation`;
CI no lo etiqueta como ejecución productiva.

`regional_analytics_privacy.sql` crea cohortes sintéticas y verifica umbral
k=20, supresión por dominancia, redondeo por moneda, protección contra
recalcular el mismo mes, ausencia de identificadores, permisos, inmutabilidad y
retención. Se ejecuta con `npm run test:regional-analytics`.

`client_telemetry_quota.sql` comprueba permisos mínimos, 20 aceptaciones por
minuto, saturación, separación entre identidades, reinicio de ventana y una
sola fila privada por actor. El gate complementario
`test:client-telemetry-quota-concurrency` usa 50 conexiones contra una base
desechable `cobraclaro_quota_*` y exige exactamente 20 aceptaciones.

`scale_fixture.sql` genera una distribución multiempresa parametrizable y
`performance_benchmark.sql` calcula p95 de las consultas comunes. El comando
`npm run test:performance` los orquesta y exige una base desechable recién
creada; el fixture es deliberadamente no idempotente para evitar mezclar
mediciones.
El orquestador rechaza bases cuyo nombre no comience con
`cobraclaro_scale_`.
El benchmark verifica además dos páginas por cursor sin duplicados y mide
búsqueda textual de factura y cliente. El perfil sesgado semanal contiene
10,000 clientes y verifica también el resumen global de riesgo.

`target_scale_assertions.sql`, orquestado por `npm run test:target-scale`,
exige 2,000 organizaciones distribuidas 400/país, 10 millones de facturas,
S/1,000 millones en PEN y una ventana RLS de 5,000 facturas. Es un gate manual
para infraestructura dedicada; los importes de otras monedas no se suman como
si fueran PEN.

`npm run test:http-performance` reutiliza la base ya escalada, agrega pool,
transacción RLS, serialización y HTTP, y falla por errores o percentiles. El
servidor y el token son exclusivamente un harness local; la Edge Function real
valida JWT mediante Supabase Auth.
