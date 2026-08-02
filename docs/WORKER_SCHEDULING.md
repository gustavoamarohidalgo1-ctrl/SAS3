# Programación de workers

Toda la programación periódica de la plataforma está versionada en el
repositorio como scripts `pg_cron`/`pg_net` re-ejecutables: desprograman el
trabajo si existe y lo vuelven a registrar, así que aplicarlos dos veces deja
el mismo estado. No existe scheduling externo fuera de estos archivos.

- `supabase/cron/commercial-workers.sql`: workers comerciales.
- `supabase/cron/workers.sql`: workers de plataforma.

Ambos requieren las extensiones `pg_cron` y `pg_net` y los secretos Vault
`project_url` y `publishable_key`, más un secreto propio por worker con la
clave `worker_secret_<nombre_del_worker_con_guiones_bajos>` (por ejemplo
`worker_secret_process_messages`). Cada llamada HTTP lleva `apikey` y
`x-worker-secret`; las funciones tienen `verify_jwt=false` porque el cron no
transporta sesión de usuario, pero cada worker rechaza cualquier solicitud
cuyo secreto no coincida con el suyo en tiempo constante. Las funciones
invocadoras (`private.invoke_commercial_worker`,
`private.invoke_platform_worker`) son `security definer`, tienen revocado el
acceso desde `public`, sólo aceptan nombres de worker de una lista cerrada y
fallan con excepción si el secreto Vault del worker no existe.

Instalación o actualización sobre la base del proyecto:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/cron/commercial-workers.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/cron/workers.sql
```

## Schedule

| Trabajo pg_cron | Función | Frecuencia | Justificación |
| --- | --- | --- | --- |
| `cobraclaro-portfolio-imports` | `process-portfolio-imports` | cada minuto | Reclama trabajos de importación pendientes. |
| `cobraclaro-secure-documents` | `process-secure-documents` | cada minuto | Genera PDF y exportaciones ARCO solicitadas. |
| `cobraclaro-template-submissions` | `process-template-submissions` | cada minuto | Envía borradores y sincroniza revisiones del proveedor. |
| `cobraclaro-outbox` | `process-outbox` | cada minuto | El SLO operativo alerta sobre eventos con más de 300 segundos sin despachar. |
| `cobraclaro-messages` | `process-messages` | cada minuto | El backoff mínimo de reintento es de 30 segundos. |
| `cobraclaro-bank-sync` | `process-bank-sync` | cada 5 minutos | La conciliación alimenta la cobranza del día; los trabajos traen lease y backoff propios. |
| `cobraclaro-tax-sync` | `process-tax-sync` | cada 15 minutos | Los portales tributarios publican con desfase y limitan peticiones. |
| `cobraclaro-collection-automation` | `process-collection-automation` | diario 11:10 UTC | Materializa reglas de cobranza antes del horario de contacto matutino (06:10 en Perú). |
| `cobraclaro-retention` | `process-retention` | diario 03:20 UTC | Las purgas de retención son destructivas; corren en la ventana de menor tráfico. |
| `cobraclaro-regional-analytics` | `process-regional-analytics` | diario 04:35 UTC | Recalcula de forma idempotente la analítica del mes anterior tras cerrar el día de ingesta. |

Todas las expresiones cron se interpretan en UTC, que es la zona horaria de
`cron.schedule` en Supabase.

## Operación

- Alta de un worker nuevo: crear la función con `verify_jwt=false` y validación
  de `x-worker-secret` mediante `requireWorkerSecret` de
  `supabase/functions/_shared/require-auth.ts`, añadirla a la lista cerrada del
  invocador correspondiente, registrar su trabajo en el script cron que le
  aplique y dar de alta su secreto propio en Vault
  (`worker_secret_<nombre_del_worker>`) y en las variables de entorno de la
  función (`WORKER_SECRET_<NOMBRE_DEL_WORKER>`). Sin ese paso el worker queda
  desplegado pero nunca se ejecuta.
- Verificación: `select jobname, schedule, active from cron.job order by 1;`
  debe listar exactamente los diez trabajos anteriores.
- Salud: cada worker registra logs estructurados con `requestId` y `worker_id`;
  los comerciales además exponen `select public.commercial_worker_health();`
  (véase `docs/COMMERCIAL_OPERATIONS.md`). Cualquier respuesta HTTP 5xx o
  contador `failed` mayor que cero debe alertar.
- Rotación de secretos: cada worker rota de forma independiente; actualizar su
  clave Vault `worker_secret_<nombre_del_worker>` y la variable de entorno
  `WORKER_SECRET_<NOMBRE_DEL_WORKER>` de la función correspondiente. No hace
  falta reprogramar los trabajos ni tocar a los demás workers. El antiguo
  secreto compartido `worker_shared_secret` / `WORKER_SHARED_SECRET` quedó
  retirado: el corte es limpio porque los scripts cron y las funciones se
  despliegan juntos.
