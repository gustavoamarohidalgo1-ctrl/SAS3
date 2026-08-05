-- migration-mode: expand

-- Registra un lote completo dentro de una única transacción PostgreSQL. Cada
-- elemento reutiliza la autoridad existente de register_payment y recibe una
-- subclave idempotente estable; cualquier fallo revierte todo el lote.
create or replace function public.register_bulk_payment(
  payment_items jsonb,
  method text,
  reference text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  request_hash text;
  stored_hash text;
  stored_response jsonb;
  stored_completed_at timestamptz;
  item record;
  item_response jsonb;
  responses jsonb := '[]'::jsonb;
  response jsonb;
  total_amount numeric(18, 4);
  payment_currency text;
  approval_threshold numeric(18, 4);
  approval_id uuid;
  approval_payload_hash text;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception 'El rol no puede registrar pagos.';
  end if;
  if idempotency_key is null or length(trim(idempotency_key)) < 8 then
    raise exception 'La clave idempotente es obligatoria.';
  end if;
  if jsonb_typeof(payment_items) <> 'array'
     or jsonb_array_length(payment_items) < 1
     or jsonb_array_length(payment_items) > 100 then
    raise exception 'El lote debe contener entre 1 y 100 pagos.';
  end if;
  if method not in ('transfer', 'yape', 'plin', 'cash', 'check') then
    raise exception 'El método de pago no es válido.';
  end if;
  if length(coalesce(reference, '')) > 200 then
    raise exception 'La referencia supera 200 caracteres.';
  end if;
  if (
    select count(*) <> count(distinct value ->> 'invoiceId')
    from jsonb_array_elements(payment_items)
  ) then
    raise exception 'El lote contiene facturas duplicadas.';
  end if;
  if (select count(distinct value ->> 'currency') <> 1
      from jsonb_array_elements(payment_items)) then
    raise exception 'Todos los pagos del lote deben usar la misma moneda.';
  end if;
  select sum((value ->> 'amount')::numeric), min(value ->> 'currency')
  into total_amount, payment_currency
  from jsonb_array_elements(payment_items);
  if total_amount <= 0 then
    raise exception 'El total del lote debe ser mayor que cero.';
  end if;

  request_hash := encode(
    digest(
      concat_ws('|', payment_items::text, method, coalesce(reference, '')),
      'sha256'
    ),
    'hex'
  );

  insert into public.idempotency_keys
    (organization_id, key, operation, request_hash, locked_at)
  values
    (current_org_id, idempotency_key, 'register_bulk_payment', request_hash, now())
  on conflict on constraint idempotency_keys_organization_key_unique
  do nothing;

  select keys.request_hash, keys.response_body, keys.completed_at
  into stored_hash, stored_response, stored_completed_at
  from public.idempotency_keys as keys
  where keys.organization_id = current_org_id
    and keys.key = register_bulk_payment.idempotency_key
  for update;

  if stored_hash <> request_hash then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored_completed_at is not null then
    return stored_response;
  end if;

  select financial_approval_threshold into approval_threshold
  from public.organizations where id = current_org_id;
  if approval_threshold is not null and total_amount >= approval_threshold then
    approval_payload_hash := encode(digest(jsonb_build_object(
      'paymentItems', payment_items,
      'method', method,
      'reference', reference
    )::text, 'sha256'), 'hex');
    select id into approval_id from public.financial_approval_requests
    where organization_id = current_org_id
      and operation = 'bulk_payment'
      and payload_hash = approval_payload_hash
      and amount = total_amount
      and currency = payment_currency
      and status = 'approved'
      and expires_at > clock_timestamp()
    order by decided_at asc
    limit 1
    for update skip locked;
    if approval_id is null then
      raise exception 'El lote supera el umbral y requiere una aprobación vigente.'
        using errcode = '42501';
    end if;
    update public.financial_approval_requests
    set status = 'consumed', consumed_at = clock_timestamp()
    where id = approval_id;
    insert into public.audit_events
      (organization_id, actor_id, entity_type, entity_id, action, metadata)
    values (current_org_id, current_actor_id, 'financial_approval', approval_id,
      'consumed', jsonb_build_object('operation', 'bulk_payment',
        'amount', total_amount, 'currency', payment_currency));
  end if;

  for item in
    select value, ordinality
    from jsonb_array_elements(payment_items) with ordinality
  loop
    if nullif(item.value ->> 'invoiceId', '') is null
       or nullif(item.value ->> 'amount', '') is null
       or nullif(item.value ->> 'currency', '') is null then
      raise exception 'Cada pago requiere factura, monto y moneda.';
    end if;
    item_response := public.register_payment(
      (item.value ->> 'invoiceId')::uuid,
      (item.value ->> 'amount')::numeric,
      item.value ->> 'currency',
      method,
      reference,
      concat(idempotency_key, ':', item.ordinality)
    );
    responses := responses || jsonb_build_array(item_response);
  end loop;

  response := jsonb_build_object(
    'count', jsonb_array_length(responses),
    'payments', responses
  );
  update public.idempotency_keys
  set response_status = 201,
      response_body = response,
      completed_at = now(),
      locked_at = null
  where idempotency_keys.organization_id = current_org_id
    and key = register_bulk_payment.idempotency_key;
  return response;
end;
$$;

revoke all on function public.register_bulk_payment(jsonb, text, text, text)
from public, anon;
grant execute on function public.register_bulk_payment(jsonb, text, text, text)
to authenticated;
