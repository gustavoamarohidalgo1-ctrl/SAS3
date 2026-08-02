-- migration-mode: expand
-- description: Intercambio de enlaces por sesiones públicas acotadas.

alter table public.payment_links
  add column if not exists consumed_at timestamptz;

create table if not exists public.portal_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  payment_link_id uuid not null references public.payment_links(id)
    on delete cascade,
  session_hash text not null unique,
  expires_at timestamptz not null,
  last_accessed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists portal_sessions_expiry_idx
on public.portal_sessions (expires_at)
where revoked_at is null;

create table if not exists public.portal_rate_limits (
  fingerprint_hash text not null,
  bucket_started_at timestamptz not null,
  attempts integer not null default 1 check (attempts > 0),
  primary key (fingerprint_hash, bucket_started_at)
);

alter table public.portal_sessions enable row level security;
alter table public.portal_rate_limits enable row level security;

create policy "authorized members read portal sessions"
on public.portal_sessions for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector')
);

create or replace function public.exchange_payment_link(
  raw_token text,
  fingerprint_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  link record;
  bucket timestamptz := date_trunc('minute', clock_timestamp());
  current_attempts integer;
  raw_session text := encode(gen_random_bytes(32), 'hex');
  session_expiry timestamptz := clock_timestamp() + interval '30 minutes';
begin
  if length(coalesce(raw_token, '')) <> 64
     or fingerprint_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  delete from public.portal_rate_limits
  where portal_rate_limits.fingerprint_hash =
      exchange_payment_link.fingerprint_hash
    and bucket_started_at < bucket - interval '10 minutes';
  insert into public.portal_rate_limits (
    fingerprint_hash, bucket_started_at, attempts
  ) values (fingerprint_hash, bucket, 1)
  on conflict (fingerprint_hash, bucket_started_at) do update
    set attempts = portal_rate_limits.attempts + 1
  returning attempts into current_attempts;
  if current_attempts > 10 then
    return jsonb_build_object('rateLimited', true);
  end if;

  select payment_link.id, payment_link.organization_id,
    payment_link.client_id, payment_link.expires_at
  into link
  from public.payment_links payment_link
  where payment_link.token_hash = encode(digest(raw_token, 'sha256'), 'hex')
    and payment_link.revoked_at is null
    and payment_link.consumed_at is null
    and payment_link.expires_at > clock_timestamp()
  for update;
  if not found then return null; end if;

  update public.payment_links
  set consumed_at = clock_timestamp()
  where id = link.id;
  insert into public.portal_sessions (
    organization_id, client_id, payment_link_id, session_hash, expires_at
  ) values (
    link.organization_id, link.client_id, link.id,
    encode(digest(raw_session, 'sha256'), 'hex'), session_expiry
  );
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    link.organization_id, null, 'payment_link', link.id, 'exchanged',
    jsonb_build_object('sessionExpiresAt', session_expiry)
  );
  return jsonb_build_object(
    'sessionToken', raw_session,
    'expiresAt', session_expiry
  );
end;
$$;

create or replace function public.resolve_portal_session(raw_session text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_session record;
  response jsonb;
begin
  if length(coalesce(raw_session, '')) <> 64 then return null; end if;
  select portal_session.id, portal_session.organization_id,
    portal_session.client_id, portal_session.expires_at
  into selected_session
  from public.portal_sessions portal_session
  where portal_session.session_hash =
      encode(digest(raw_session, 'sha256'), 'hex')
    and portal_session.revoked_at is null
    and portal_session.expires_at > clock_timestamp()
  for update;
  if not found then return null; end if;

  update public.portal_sessions
  set last_accessed_at = clock_timestamp()
  where id = selected_session.id;
  select jsonb_build_object(
    'client', jsonb_build_object(
      'name', client.legal_name,
      'contactName', client.contact_name
    ),
    'currency', organization.currency,
    'expiresAt', selected_session.expires_at,
    'paymentsEnabled', false,
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', invoice.id,
        'number', invoice.number,
        'issuedAt', invoice.issued_at,
        'dueAt', invoice.due_at,
        'outstandingAmount', invoice.outstanding_amount,
        'currency', invoice.currency
      ) order by invoice.due_at)
      from public.invoices invoice
      where invoice.organization_id = selected_session.organization_id
        and invoice.client_id = selected_session.client_id
        and invoice.status in ('pending', 'promised')
        and invoice.deleted_at is null
    ), '[]'::jsonb)
  ) into response
  from public.clients client
  join public.organizations organization
    on organization.id = client.organization_id
  where client.id = selected_session.client_id
    and client.organization_id = selected_session.organization_id
    and client.deleted_at is null;
  return response;
end;
$$;

create or replace function public.revoke_payment_link(link_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede revocar enlaces.';
  end if;
  update public.payment_links set revoked_at = clock_timestamp()
  where id = link_id and organization_id = current_org_id
    and revoked_at is null;
  if not found then raise exception 'El enlace no existe o ya fue revocado.'; end if;
  update public.portal_sessions set revoked_at = clock_timestamp()
  where payment_link_id = link_id and organization_id = current_org_id
    and revoked_at is null;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'payment_link', link_id, 'revoked',
    '{}'::jsonb
  );
end;
$$;

revoke all on function public.exchange_payment_link(text, text)
from public, anon, authenticated;
grant execute on function public.exchange_payment_link(text, text)
to service_role;
revoke all on function public.resolve_portal_session(text)
from public, anon, authenticated;
grant execute on function public.resolve_portal_session(text) to service_role;
revoke all on function public.revoke_payment_link(uuid) from public, anon;
grant execute on function public.revoke_payment_link(uuid) to authenticated;
revoke all on table public.portal_rate_limits from public, anon, authenticated;
