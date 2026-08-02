-- migration-mode: expand
-- description: Catálogo autoritativo de plantillas sincronizadas con el proveedor.

create table if not exists public.message_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  provider_key text not null default 'meta-cloud',
  external_id text,
  name text not null check (length(trim(name)) between 1 and 100),
  language text not null check (language ~ '^[a-z]{2}([_-][A-Z]{2})?$'),
  status text not null
    check (status in ('pending', 'approved', 'rejected', 'paused', 'disabled')),
  category text,
  last_synced_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id, provider_key, name, language)
);

alter table public.message_templates enable row level security;

create policy "members read organization message templates"
on public.message_templates for select
using (organization_id = public.current_organization_id());

create or replace function private.require_approved_message_template()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.direction = 'outbound' and new.channel = 'whatsapp' and not exists (
    select 1 from public.message_templates template
    where template.organization_id = new.organization_id
      and template.name = new.template_name
      and template.language = coalesce(new.template_language, 'es_PE')
      and template.status = 'approved'
  ) then
    raise exception 'La plantilla no está aprobada o sincronizada.';
  end if;
  return new;
end;
$$;

drop trigger if exists require_approved_message_template
on public.message_events;
create trigger require_approved_message_template
before insert on public.message_events
for each row execute function private.require_approved_message_template();

create or replace function private.require_approved_rule_template()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.active and new.channel = 'whatsapp'
     and not new.require_human_approval and not exists (
    select 1 from public.message_templates template
    where template.organization_id = new.organization_id
      and template.name = new.template_name
      and template.status = 'approved'
  ) then
    raise exception 'La estrategia requiere una plantilla aprobada.';
  end if;
  return new;
end;
$$;

drop trigger if exists require_approved_rule_template
on public.collection_rules;
create trigger require_approved_rule_template
before insert or update on public.collection_rules
for each row execute function private.require_approved_rule_template();

revoke all on table public.message_templates from anon, authenticated;
grant select on table public.message_templates to authenticated;
revoke all on function private.require_approved_message_template()
from public, anon, authenticated;
revoke all on function private.require_approved_rule_template()
from public, anon, authenticated;
