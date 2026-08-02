-- migration-mode: expand
-- description: MFA autoritativo para mutaciones administrativas.

create or replace function private.current_authentication_assurance_level()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.aal', true), ''),
    (
      nullif(current_setting('request.jwt.claims', true), '')::jsonb
      ->> 'aal'
    )
  )
$$;

create or replace function private.enforce_administrator_mfa()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if auth.uid() is not null
     and public.current_member_role() in ('owner', 'admin')
     and private.current_authentication_assurance_level()
       is distinct from 'aal2' then
    raise exception 'Esta operación administrativa requiere MFA.'
      using errcode = '42501',
            hint = 'Verifica un código TOTP para elevar la sesión a AAL2.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.current_authentication_assurance_level()
  from public, anon, authenticated;
revoke all on function private.enforce_administrator_mfa()
  from public, anon, authenticated;

create trigger organizations_require_administrator_mfa
before insert or update or delete on public.organizations
for each row execute function private.enforce_administrator_mfa();

create trigger profiles_require_administrator_mfa
before insert or update or delete on public.profiles
for each row execute function private.enforce_administrator_mfa();

create trigger clients_require_administrator_mfa
before insert or update or delete on public.clients
for each row execute function private.enforce_administrator_mfa();

create trigger client_contacts_require_administrator_mfa
before insert or update or delete on public.client_contacts
for each row execute function private.enforce_administrator_mfa();

create trigger credit_evaluations_require_administrator_mfa
before insert or update or delete on public.credit_evaluations
for each row execute function private.enforce_administrator_mfa();

create trigger invoices_require_administrator_mfa
before insert or update or delete on public.invoices
for each row execute function private.enforce_administrator_mfa();

create trigger payment_promises_require_administrator_mfa
before insert or update or delete on public.payment_promises
for each row execute function private.enforce_administrator_mfa();

create trigger payments_require_administrator_mfa
before insert or update or delete on public.payments
for each row execute function private.enforce_administrator_mfa();

create trigger collection_rules_require_administrator_mfa
before insert or update or delete on public.collection_rules
for each row execute function private.enforce_administrator_mfa();

create trigger collection_tasks_require_administrator_mfa
before insert or update or delete on public.collection_tasks
for each row execute function private.enforce_administrator_mfa();

create trigger invoice_disputes_require_administrator_mfa
before insert or update or delete on public.invoice_disputes
for each row execute function private.enforce_administrator_mfa();

create trigger payment_links_require_administrator_mfa
before insert or update or delete on public.payment_links
for each row execute function private.enforce_administrator_mfa();

create trigger tax_connections_require_administrator_mfa
before insert or update or delete on public.tax_connections
for each row execute function private.enforce_administrator_mfa();

create trigger tax_documents_staging_require_administrator_mfa
before insert or update or delete on public.tax_documents_staging
for each row execute function private.enforce_administrator_mfa();

create trigger tax_sync_jobs_require_administrator_mfa
before insert or update or delete on public.tax_sync_jobs
for each row execute function private.enforce_administrator_mfa();

create trigger bank_connections_require_administrator_mfa
before insert or update or delete on public.bank_connections
for each row execute function private.enforce_administrator_mfa();

create trigger bank_movements_require_administrator_mfa
before insert or update or delete on public.bank_movements
for each row execute function private.enforce_administrator_mfa();

create trigger bank_sync_jobs_require_administrator_mfa
before insert or update or delete on public.bank_sync_jobs
for each row execute function private.enforce_administrator_mfa();

create trigger whatsapp_connections_require_administrator_mfa
before insert or update or delete on public.whatsapp_connections
for each row execute function private.enforce_administrator_mfa();

create trigger message_events_require_administrator_mfa
before insert or update or delete on public.message_events
for each row execute function private.enforce_administrator_mfa();

create trigger feature_flags_require_administrator_mfa
before insert or update or delete on public.feature_flags
for each row execute function private.enforce_administrator_mfa();

create trigger api_clients_require_administrator_mfa
before insert or update or delete on public.api_clients
for each row execute function private.enforce_administrator_mfa();
