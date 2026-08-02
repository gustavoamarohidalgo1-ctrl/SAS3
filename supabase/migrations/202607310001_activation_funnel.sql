-- migration-mode: expand
-- description: Embudo de activación del piloto agregado por día y organización.

-- Agregado PII-free por día: conserva conteos, nunca eventos individuales.
create table public.activation_events_daily (
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  day date not null,
  event_name text not null check (
    event_name in (
      'csv_import.completed',
      'payment.registered',
      'promise.registered',
      'client.created'
    )
  ),
  capability text not null,
  event_count integer not null default 0 check (event_count >= 0),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id, day, event_name)
);

alter table public.activation_events_daily enable row level security;
create policy "members read activation events daily"
on public.activation_events_daily for select
using (organization_id = public.current_organization_id());

-- Única vía de escritura: service_role (la ingesta de telemetría ya validó
-- la sesión, la cuota y el contrato del evento).
create or replace function public.record_activation_event(
  organization_id uuid,
  event_name text,
  capability text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if record_activation_event.organization_id is null
     or not exists (
       select 1
       from public.organizations organization
       where organization.id = record_activation_event.organization_id
     ) then
    raise exception 'La organización no existe.'
      using errcode = '22023';
  end if;
  if record_activation_event.event_name not in (
    'csv_import.completed',
    'payment.registered',
    'promise.registered',
    'client.created'
  ) then
    raise exception 'El evento de activación no existe.'
      using errcode = '22023';
  end if;
  if record_activation_event.capability !~ '^[a-z][a-z0-9-]{1,39}$' then
    raise exception 'capability no es válida.'
      using errcode = '22023';
  end if;
  insert into public.activation_events_daily (
    organization_id, day, event_name, capability, event_count
  ) values (
    record_activation_event.organization_id,
    current_date,
    record_activation_event.event_name,
    record_activation_event.capability,
    1
  )
  on conflict (organization_id, day, event_name)
  do update set
    event_count = activation_events_daily.event_count + 1,
    updated_at = clock_timestamp();
end;
$$;

revoke all on table public.activation_events_daily from anon, authenticated;
grant select on table public.activation_events_daily to authenticated;
revoke all on function public.record_activation_event(uuid, text, text)
from public, anon, authenticated;
grant execute on function public.record_activation_event(uuid, text, text)
to service_role;
