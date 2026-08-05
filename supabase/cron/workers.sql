\set ON_ERROR_STOP on

-- Requiere pg_cron, pg_net y estos secretos en Vault:
-- project_url, publishable_key y un secreto propio por worker con la clave
-- worker_secret_<nombre_con_guiones_bajos> (p. ej. worker_secret_process_outbox).
-- Cubre los workers de plataforma; los comerciales viven en
-- supabase/cron/commercial-workers.sql. El schedule completo está documentado
-- en docs/WORKER_SCHEDULING.md.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function private.invoke_platform_worker(worker_name text)
returns bigint
language plpgsql
security definer
set search_path = public, private, vault, net
as $$
declare
  project_url text;
  publishable_key text;
  worker_secret text;
begin
  if worker_name not in (
    'process-outbox',
    'process-messages',
    'process-bank-sync',
    'process-tax-sync',
    'process-collection-automation',
    'process-retention',
    'process-regional-analytics',
    'process-payment-refunds',
    'anchor-financial-audit',
    'process-payment-settlements',
    'probe-financial-providers',
    'process-financial-exports',
    'maintain-financial-storage',
    'process-platform-automation'
  ) then
    raise exception 'Worker de plataforma no permitido.';
  end if;
  select decrypted_secret into project_url
  from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into publishable_key
  from vault.decrypted_secrets where name = 'publishable_key';
  -- Cada worker tiene su propio secreto: worker_secret_<nombre del worker>.
  select decrypted_secret into worker_secret
  from vault.decrypted_secrets
  where name = 'worker_secret_' || replace(worker_name, '-', '_');
  if project_url is null or publishable_key is null then
    raise exception 'Faltan secretos Vault para workers de plataforma.';
  end if;
  if worker_secret is null then
    raise exception 'Falta el secreto Vault worker_secret_% para el worker %.',
      replace(worker_name, '-', '_'), worker_name;
  end if;
  return net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/' || worker_name,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', publishable_key,
      'x-worker-secret', worker_secret,
      'x-request-id', gen_random_uuid()::text
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 50000
  );
end;
$$;
revoke all on function private.invoke_platform_worker(text) from public;

-- Re-ejecutable: desprograma antes de programar.
select cron.unschedule(jobid)
from cron.job
where jobname in (
  'cobraclaro-outbox',
  'cobraclaro-messages',
  'cobraclaro-bank-sync',
  'cobraclaro-tax-sync',
  'cobraclaro-collection-automation',
  'cobraclaro-retention',
  'cobraclaro-regional-analytics',
  'cobraclaro-payment-refunds',
  'cobraclaro-financial-audit-anchor',
  'cobraclaro-payment-settlements',
  'cobraclaro-financial-provider-probes',
  'cobraclaro-financial-exports',
  'cobraclaro-financial-storage',
  'cobraclaro-platform-automation'
);

-- Cada minuto: el dispatcher del Outbox alerta cuando el evento o mensaje más
-- antiguo supera 300 segundos; una frecuencia mayor dejaría el SLO sin datos.
select cron.schedule(
  'cobraclaro-outbox',
  '* * * * *',
  $$select private.invoke_platform_worker('process-outbox');$$
);
-- Cada minuto: la cola de WhatsApp usa backoff mínimo de 30 segundos, así que
-- un reintento queda listo antes del siguiente barrido.
select cron.schedule(
  'cobraclaro-messages',
  '* * * * *',
  $$select private.invoke_platform_worker('process-messages');$$
);
-- Cada 5 minutos: la conciliación bancaria alimenta la cobranza del día y los
-- trabajos ya traen lease y backoff propios; más frecuencia solo añadiría
-- llamadas vacías al proveedor.
select cron.schedule(
  'cobraclaro-bank-sync',
  '*/5 * * * *',
  $$select private.invoke_platform_worker('process-bank-sync');$$
);
-- Cada 15 minutos: los portales tributarios publican documentos con desfase y
-- limitan peticiones; un barrido más denso no descubre documentos nuevos.
select cron.schedule(
  'cobraclaro-tax-sync',
  '*/15 * * * *',
  $$select private.invoke_platform_worker('process-tax-sync');$$
);
-- Diario 11:10 UTC (06:10 en Perú): materializa las reglas de cobranza en
-- tareas y mensajes antes del horario de contacto matutino.
select cron.schedule(
  'cobraclaro-collection-automation',
  '10 11 * * *',
  $$select private.invoke_platform_worker('process-collection-automation');$$
);
-- Diario 03:20 UTC: las purgas de retención son destructivas y corren en la
-- ventana de menor tráfico.
select cron.schedule(
  'cobraclaro-retention',
  '20 3 * * *',
  $$select private.invoke_platform_worker('process-retention');$$
);
-- Diario 04:35 UTC: recalcula de forma idempotente la analítica regional del
-- mes anterior una vez cerrado el día de ingesta.
select cron.schedule(
  'cobraclaro-regional-analytics',
  '35 4 * * *',
  $$select private.invoke_platform_worker('process-regional-analytics');$$
);
-- Cada minuto: las devoluciones ya aprobadas se reclaman por estado y la
-- pasarela recibe una clave idempotente por solicitud.
select cron.schedule(
  'cobraclaro-payment-refunds',
  '* * * * *',
  $$select private.invoke_platform_worker('process-payment-refunds');$$
);
-- Cada hora: publica la punta de cada cadena financiera y captura la ventana
-- SLO. La falta de configuración externa produce un fallo visible, no un
-- anclaje local presentado como externo.
select cron.schedule(
  'cobraclaro-financial-audit-anchor',
  '7 * * * *',
  $$select private.invoke_platform_worker('anchor-financial-audit');$$
);
-- Cada 5 minutos: importa liquidaciones incrementales y deja trazabilidad de
-- comisiones, impuestos y diferencias antes del cierre contable.
select cron.schedule(
  'cobraclaro-payment-settlements',
  '*/5 * * * *',
  $$select private.invoke_platform_worker('process-payment-settlements');$$
);
-- Cada 5 minutos: detecta indisponibilidad antes de que llegue el usuario y
-- alimenta el circuit breaker compartido por cobros y devoluciones.
select cron.schedule(
  'cobraclaro-financial-provider-probes',
  '2-59/5 * * * *',
  $$select private.invoke_platform_worker('probe-financial-providers');$$
);
-- Cada minuto: reclama exportaciones con lease; los reintentos son seguros
-- porque el artefacto se identifica por el id inmutable del trabajo.
select cron.schedule(
  'cobraclaro-financial-exports',
  '* * * * *',
  $$select private.invoke_platform_worker('process-financial-exports');$$
);
-- Diario 02:45 UTC: crea particiones con dos años de anticipación y procesa
-- solicitudes de archivo fuera de la hora de mayor tráfico.
select cron.schedule(
  'cobraclaro-financial-storage',
  '45 2 * * *',
  $$select private.invoke_platform_worker('maintain-financial-storage');$$
);
-- Cada minuto: ejecuta backtests acotados, reportes vencidos, expiración de
-- accesos temporales y entregas externas con lease y backoff.
select cron.schedule(
  'cobraclaro-platform-automation',
  '* * * * *',
  $$select private.invoke_platform_worker('process-platform-automation');$$
);
