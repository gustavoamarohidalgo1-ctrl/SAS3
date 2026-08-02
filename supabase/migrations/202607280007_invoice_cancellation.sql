-- migration-mode: expand
-- description: Anulación autoritativa de facturas sin pagos.

alter table public.invoices
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_reason text;

create or replace function public.cancel_invoice(
  invoice_id uuid,
  reason text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'invoice.cancelled', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_hash text;
  stored_hash text;
  stored_operation text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null
     or public.current_member_role() not in ('owner', 'admin') then
    raise exception 'Solo administradores pueden anular facturas.';
  end if;
  if length(trim(coalesce(reason, ''))) not between 3 and 500 then
    raise exception 'El motivo de anulación no es válido.';
  end if;
  if length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  request_hash := encode(
    digest(concat_ws('|', invoice_id, trim(reason)), 'sha256'), 'hex'
  );
  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values (
    current_org_id, idempotency_key, 'cancel_invoice', request_hash, now()
  ) on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;
  select keys.request_hash, keys.operation, keys.response_body,
    keys.completed_at
  into stored_hash, stored_operation, stored_response, stored_completed_at
  from public.idempotency_keys keys
  where keys.organization_id = current_org_id
    and keys.key = cancel_invoice.idempotency_key
  for update;
  if stored_hash <> request_hash or stored_operation <> 'cancel_invoice' then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then return stored_response; end if;
  if exists (
    select 1 from public.payments
    where organization_id = current_org_id
      and payments.invoice_id = cancel_invoice.invoice_id
  ) then
    raise exception 'Una factura con pagos requiere una reversión auditada.';
  end if;
  update public.invoices set
    status = 'cancelled',
    outstanding_amount = 0,
    cancelled_at = clock_timestamp(),
    cancellation_reason = trim(reason),
    updated_at = clock_timestamp()
  where id = cancel_invoice.invoice_id
    and organization_id = current_org_id
    and status in ('pending', 'promised')
    and deleted_at is null;
  if not found then
    raise exception 'La factura no puede anularse.';
  end if;
  update public.collection_tasks set cancelled_at = clock_timestamp()
  where organization_id = current_org_id
    and collection_tasks.invoice_id = cancel_invoice.invoice_id
    and completed_at is null and cancelled_at is null;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'invoice', invoice_id, 'cancelled',
    jsonb_build_object('reason', trim(reason))
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'invoice', invoice_id, 'invoice.cancelled', 1,
    jsonb_build_object('reason', trim(reason))
  );
  response := jsonb_build_object('invoiceId', invoice_id, 'cancelled', true);
  update public.idempotency_keys set
    response_status = 200, response_body = response,
    completed_at = now(), locked_at = null
  where organization_id = current_org_id
    and key = cancel_invoice.idempotency_key;
  return response;
end;
$$;

revoke all on function public.cancel_invoice(uuid, text, text)
from public, anon;
grant execute on function public.cancel_invoice(uuid, text, text)
to authenticated;

create or replace function public.search_cancelled_invoice_page(
  search_text text default '',
  cursor_due_at date default null,
  cursor_id uuid default null,
  page_size integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  normalized_search text := lower(trim(coalesce(search_text, '')));
  response jsonb;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if page_size not between 1 and 100
     or length(coalesce(search_text, '')) > 200
     or ((cursor_due_at is null) <> (cursor_id is null)) then
    raise exception 'La página solicitada no es válida.';
  end if;
  with page_plus_one as materialized (
    select invoice.*, client.legal_name, client.tax_id,
      client.contact_name, client.phone, client.credit_limit,
      client.credit_currency, client.risk
    from public.invoices invoice
    join public.clients client
      on client.id = invoice.client_id
     and client.organization_id = invoice.organization_id
    where invoice.organization_id = current_org_id
      and invoice.status = 'cancelled'
      and invoice.deleted_at is null and client.deleted_at is null
      and (
        cursor_due_at is null
        or (invoice.due_at, invoice.id) > (cursor_due_at, cursor_id)
      )
      and (
        normalized_search = ''
        or position(normalized_search in lower(invoice.number)) > 0
        or position(normalized_search in lower(client.legal_name)) > 0
        or position(normalized_search in lower(coalesce(client.tax_id, ''))) > 0
      )
    order by invoice.due_at, invoice.id
    limit page_size + 1
  ), visible as materialized (
    select * from page_plus_one order by due_at, id limit page_size
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'number', number, 'clientId', client_id,
        'issuedAt', issued_at, 'dueAt', due_at,
        'amount', original_amount, 'outstandingAmount', outstanding_amount,
        'currency', currency, 'status', status,
        'client', jsonb_build_object(
          'id', client_id, 'name', legal_name, 'taxId', tax_id,
          'contactName', contact_name, 'phone', phone,
          'creditLimit', credit_limit, 'creditCurrency', credit_currency,
          'risk', risk
        )
      ) order by due_at, id) from visible
    ), '[]'::jsonb),
    'totalCount', null,
    'hasMore', (select count(*) > page_size from page_plus_one),
    'nextCursor', case
      when (select count(*) > page_size from page_plus_one) then (
        select jsonb_build_object('dueAt', due_at, 'id', id)
        from visible order by due_at desc, id desc limit 1
      ) else null end
  ) into response;
  return response;
end;
$$;

revoke all on function public.search_cancelled_invoice_page(
  text, date, uuid, integer
) from public, anon;
grant execute on function public.search_cancelled_invoice_page(
  text, date, uuid, integer
) to authenticated;
