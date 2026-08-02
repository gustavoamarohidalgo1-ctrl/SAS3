\set ON_ERROR_STOP on

-- Requiere pg_cron, pg_net y estos secretos en Vault:
-- project_url, publishable_key y un secreto propio por worker con la clave
-- worker_secret_<nombre_con_guiones_bajos> (p. ej.
-- worker_secret_process_portfolio_imports).
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function private.invoke_commercial_worker(worker_name text)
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
    'process-portfolio-imports',
    'process-secure-documents',
    'process-template-submissions'
  ) then
    raise exception 'Worker comercial no permitido.';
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
    raise exception 'Faltan secretos Vault para workers comerciales.';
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
revoke all on function private.invoke_commercial_worker(text) from public;

select cron.unschedule(jobid)
from cron.job
where jobname in (
  'cobraclaro-portfolio-imports',
  'cobraclaro-secure-documents',
  'cobraclaro-template-submissions'
);

select cron.schedule(
  'cobraclaro-portfolio-imports',
  '* * * * *',
  $$select private.invoke_commercial_worker('process-portfolio-imports');$$
);
select cron.schedule(
  'cobraclaro-secure-documents',
  '* * * * *',
  $$select private.invoke_commercial_worker('process-secure-documents');$$
);
select cron.schedule(
  'cobraclaro-template-submissions',
  '* * * * *',
  $$select private.invoke_commercial_worker('process-template-submissions');$$
);
