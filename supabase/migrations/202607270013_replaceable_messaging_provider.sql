-- migration-mode: expand
-- description: Identidad de proveedor desacoplada para conexiones de mensajería.

alter table public.whatsapp_connections
  add column provider_key text not null default 'meta-whatsapp-v1',
  add column provider_account_id text;

update public.whatsapp_connections
set provider_account_id = phone_number_id
where provider_account_id is null;

create or replace function public.default_messaging_provider_account()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.provider_account_id :=
    coalesce(nullif(trim(new.provider_account_id), ''), new.phone_number_id);
  return new;
end;
$$;

create trigger whatsapp_connections_default_provider_account
before insert or update of provider_account_id, phone_number_id
on public.whatsapp_connections
for each row execute function public.default_messaging_provider_account();

alter table public.whatsapp_connections
  add constraint whatsapp_connections_provider_key_valid
    check (provider_key ~ '^[a-z][a-z0-9_-]{2,63}$') not valid,
  add constraint whatsapp_connections_provider_account_valid
    check (
      provider_account_id is not null
      and length(trim(provider_account_id)) between 1 and 200
    ) not valid;

alter table public.whatsapp_connections
  validate constraint whatsapp_connections_provider_key_valid;
alter table public.whatsapp_connections
  validate constraint whatsapp_connections_provider_account_valid;

create unique index whatsapp_connections_provider_account_unique
  on public.whatsapp_connections (provider_key, provider_account_id);

revoke all on function public.default_messaging_provider_account()
from public, anon, authenticated;
