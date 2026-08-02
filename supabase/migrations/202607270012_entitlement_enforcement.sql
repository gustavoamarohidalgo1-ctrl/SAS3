-- migration-mode: expand
-- description: Capacidades comerciales aplicadas en la frontera transaccional.

create index invoices_organization_created_idx
  on public.invoices (organization_id, created_at);

create or replace function private.organization_entitlement_value(
  requested_organization_id uuid,
  requested_entitlement_key text
)
returns jsonb
language sql
stable
security definer
set search_path = public, private
as $$
  select entitlement.entitlement_value
  from public.subscription_plan_entitlements entitlement
  where entitlement.plan = case
    when exists (
      select 1 from public.subscriptions subscription
      where subscription.organization_id = requested_organization_id
    ) then coalesce(
      (
        select case
          when subscription.status in ('trialing', 'active', 'past_due')
            then subscription.plan
          else null
        end
        from public.subscriptions subscription
        where subscription.organization_id = requested_organization_id
      ),
      '__disabled__'
    )
    else 'trial'
  end
    and entitlement.entitlement_key = requested_entitlement_key
$$;

create or replace function private.enforce_invoice_entitlement()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  invoice_limit integer;
  organization_timezone text;
  month_start timestamptz;
  month_end timestamptz;
  current_usage integer;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(new.organization_id::text, 1201)
  );
  select
    (private.organization_entitlement_value(
      new.organization_id, 'invoices_per_month'
    ) #>> '{}')::integer,
    organization.timezone
  into invoice_limit, organization_timezone
  from public.organizations organization
  where organization.id = new.organization_id;
  if invoice_limit is null then
    raise exception 'El plan no define un límite de facturas.';
  end if;

  month_start := (
    date_trunc(
      'month',
      new.created_at at time zone organization_timezone
    ) at time zone organization_timezone
  );
  month_end := month_start + interval '1 month';
  select count(*) into current_usage
  from public.invoices invoice
  where invoice.organization_id = new.organization_id
    and invoice.created_at >= month_start
    and invoice.created_at < month_end;
  if current_usage >= invoice_limit then
    raise exception 'La organización alcanzó el límite mensual de facturas.'
      using errcode = 'P0001',
            detail = format('limit=%s;usage=%s', invoice_limit, current_usage),
            hint = 'Actualiza el plan o espera al siguiente periodo.';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_user_entitlement()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  user_limit integer;
  current_usage integer;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(new.organization_id::text, 1202)
  );
  user_limit := (
    private.organization_entitlement_value(new.organization_id, 'users')
    #>> '{}'
  )::integer;
  select count(*) into current_usage
  from public.profiles profile
  where profile.organization_id = new.organization_id;
  if user_limit is null or current_usage >= user_limit then
    raise exception 'La organización alcanzó el límite de usuarios.'
      using errcode = 'P0001',
            detail = format('limit=%s;usage=%s', user_limit, current_usage),
            hint = 'Actualiza el plan antes de agregar otro miembro.';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_api_entitlement()
returns trigger
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if coalesce((
    private.organization_entitlement_value(
      new.organization_id, 'api_access'
    ) #>> '{}'
  )::boolean, false) is not true then
    raise exception 'El plan no incluye acceso a la API.'
      using errcode = 'P0001',
            hint = 'Actualiza el plan para crear credenciales.';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_automation_entitlement()
returns trigger
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if new.direction = 'outbound'
     and coalesce((
       private.organization_entitlement_value(
         new.organization_id, 'automation'
       ) #>> '{}'
     )::boolean, false) is not true then
    raise exception 'El plan no incluye automatización de mensajes.'
      using errcode = 'P0001',
            hint = 'Actualiza el plan para enviar mensajes automáticos.';
  end if;
  return new;
end;
$$;

create trigger invoices_enforce_entitlement
before insert on public.invoices
for each row execute function private.enforce_invoice_entitlement();

create trigger profiles_enforce_entitlement
before insert on public.profiles
for each row execute function private.enforce_user_entitlement();

create trigger api_clients_enforce_entitlement
before insert on public.api_clients
for each row execute function private.enforce_api_entitlement();

create trigger message_events_enforce_entitlement
before insert on public.message_events
for each row execute function private.enforce_automation_entitlement();

revoke all on function private.organization_entitlement_value(uuid, text)
from public, anon, authenticated;
revoke all on function private.enforce_invoice_entitlement()
from public, anon, authenticated;
revoke all on function private.enforce_user_entitlement()
from public, anon, authenticated;
revoke all on function private.enforce_api_entitlement()
from public, anon, authenticated;
revoke all on function private.enforce_automation_entitlement()
from public, anon, authenticated;
