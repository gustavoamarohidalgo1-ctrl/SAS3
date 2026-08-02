-- migration-mode: expand
-- description: Enlaces opacos y lectura acotada del portal.

create or replace function public.create_payment_link(
  client_id uuid,
  expires_in_hours integer default 168
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'payment-link.created', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  raw_token text := encode(gen_random_bytes(32), 'hex');
  link_id uuid;
  expiry timestamptz;
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede generar enlaces de portal.';
  end if;
  if expires_in_hours not between 1 and 720 then
    raise exception 'La vigencia debe estar entre 1 y 720 horas.';
  end if;
  if not exists (
    select 1 from public.clients
    where id = create_payment_link.client_id
      and organization_id = current_org_id and deleted_at is null
  ) then
    raise exception 'El cliente no existe.';
  end if;
  expiry := clock_timestamp() + make_interval(hours => expires_in_hours);
  insert into public.payment_links (
    organization_id, client_id, token_hash, expires_at
  ) values (
    current_org_id, client_id,
    encode(digest(raw_token, 'sha256'), 'hex'), expiry
  ) returning id into link_id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'payment_link', link_id, 'created',
    jsonb_build_object('clientId', client_id, 'expiresAt', expiry)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'payment_link', link_id, 'payment-link.created', 1,
    jsonb_build_object('clientId', client_id, 'expiresAt', expiry)
  );
  return jsonb_build_object('token', raw_token, 'expiresAt', expiry);
end;
$$;

create or replace function public.resolve_payment_link(raw_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  link record;
  response jsonb;
begin
  if length(coalesce(raw_token, '')) <> 64 then
    return null;
  end if;
  select payment_link.organization_id, payment_link.client_id,
    payment_link.expires_at
  into link
  from public.payment_links payment_link
  where payment_link.token_hash =
      encode(digest(raw_token, 'sha256'), 'hex')
    and payment_link.revoked_at is null
    and payment_link.expires_at > clock_timestamp();
  if not found then return null; end if;
  select jsonb_build_object(
    'client', jsonb_build_object(
      'name', client.legal_name,
      'contactName', client.contact_name
    ),
    'currency', organization.currency,
    'expiresAt', link.expires_at,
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
      where invoice.organization_id = link.organization_id
        and invoice.client_id = link.client_id
        and invoice.status in ('pending', 'promised')
        and invoice.deleted_at is null
    ), '[]'::jsonb)
  ) into response
  from public.clients client
  join public.organizations organization
    on organization.id = client.organization_id
  where client.id = link.client_id
    and client.organization_id = link.organization_id
    and client.deleted_at is null;
  return response;
end;
$$;

revoke all on function public.create_payment_link(uuid, integer)
from public, anon;
grant execute on function public.create_payment_link(uuid, integer)
to authenticated;
revoke all on function public.resolve_payment_link(text)
from public, anon, authenticated;
grant execute on function public.resolve_payment_link(text) to service_role;

drop policy if exists "administrators manage payment links"
on public.payment_links;
create policy "administrators read payment links"
on public.payment_links for select
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin', 'collector')
);
