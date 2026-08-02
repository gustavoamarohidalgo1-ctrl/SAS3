-- migration-mode: expand

create or replace function public.client_activity_page(
  requested_client_id uuid,
  cursor_occurred_at timestamptz default null,
  cursor_key text default null,
  page_size integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  response jsonb;
begin
  if current_org_id is null then
    raise exception using
      errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if page_size < 1 or page_size > 100 then
    raise exception using
      errcode = 'CCVAL',
      message = 'El tamaño de página debe estar entre 1 y 100.';
  end if;
  if (cursor_occurred_at is null) <> (cursor_key is null) then
    raise exception using
      errcode = 'CCVAL',
      message = 'El cursor está incompleto.';
  end if;
  if not exists (
    select 1
    from public.clients client
    where client.id = requested_client_id
      and client.organization_id = current_org_id
      and client.deleted_at is null
  ) then
    raise exception using
      errcode = 'CC404',
      message = 'El cliente no pertenece a la organización.';
  end if;

  with activities as not materialized (
    select
      invoice.created_at as occurred_at,
      'invoice:' || invoice.id::text as event_key,
      jsonb_build_object(
        'id', invoice.id,
        'key', 'invoice:' || invoice.id::text,
        'kind', 'invoice',
        'occurredAt', invoice.created_at,
        'title', 'Factura ' || invoice.number,
        'detail', 'Vence ' || invoice.due_at::text ||
          ' · estado actual: ' || invoice.status,
        'status', 'created',
        'amount', invoice.original_amount,
        'currency', invoice.currency,
        'invoiceId', invoice.id
      ) as payload
    from public.invoices invoice
    where invoice.organization_id = current_org_id
      and invoice.client_id = requested_client_id
      and invoice.deleted_at is null

    union all

    select
      payment.paid_at,
      'payment:' || payment.id::text,
      jsonb_build_object(
        'id', payment.id,
        'key', 'payment:' || payment.id::text,
        'kind', 'payment',
        'occurredAt', payment.paid_at,
        'title', 'Pago de ' || invoice.number,
        'detail', payment.method,
        'status', 'registered',
        'amount', payment.amount,
        'currency', payment.currency,
        'invoiceId', payment.invoice_id
      )
    from public.payments payment
    join public.invoices invoice
      on invoice.id = payment.invoice_id
      and invoice.organization_id = payment.organization_id
    where payment.organization_id = current_org_id
      and invoice.client_id = requested_client_id

    union all

    select
      promise.created_at,
      'promise:' || promise.id::text,
      jsonb_build_object(
        'id', promise.id,
        'key', 'promise:' || promise.id::text,
        'kind', 'promise',
        'occurredAt', promise.created_at,
        'title', 'Promesa de ' || invoice.number,
        'detail', 'Compromiso para ' || promise.promised_for::text ||
          ' · estado actual: ' || case
          when promise.kept is true then 'kept'
          when promise.kept is false then 'broken'
          else 'active'
        end,
        'status', 'created',
        'amount', promise.promised_amount,
        'currency', promise.currency,
        'invoiceId', promise.invoice_id
      )
    from public.payment_promises promise
    join public.invoices invoice
      on invoice.id = promise.invoice_id
      and invoice.organization_id = promise.organization_id
    where promise.organization_id = current_org_id
      and invoice.client_id = requested_client_id

    union all

    select
      message.created_at,
      'message:' || message.id::text,
      jsonb_build_object(
        'id', message.id,
        'key', 'message:' || message.id::text,
        'kind', 'message',
        'occurredAt', message.created_at,
        'title', case
          when message.direction = 'inbound'
            then 'Mensaje recibido'
          else 'Mensaje enviado'
        end,
        'detail', coalesce(message.template_name, message.channel),
        'status', message.status,
        'invoiceId', message.invoice_id
      )
    from public.message_events message
    where message.organization_id = current_org_id
      and message.client_id = requested_client_id

    union all

    select
      dispute.created_at,
      'dispute:' || dispute.id::text,
      jsonb_build_object(
        'id', dispute.id,
        'key', 'dispute:' || dispute.id::text,
        'kind', 'dispute',
        'occurredAt', dispute.created_at,
        'title', 'Disputa de ' || invoice.number,
        'detail', coalesce(dispute.category, 'other') ||
          ' · estado actual: ' || dispute.status,
        'status', 'created',
        'amount', dispute.disputed_amount,
        'currency', invoice.currency,
        'invoiceId', dispute.invoice_id
      )
    from public.invoice_disputes dispute
    join public.invoices invoice
      on invoice.id = dispute.invoice_id
      and invoice.organization_id = dispute.organization_id
    where dispute.organization_id = current_org_id
      and invoice.client_id = requested_client_id

    union all

    select
      task.created_at,
      'task:' || task.id::text,
      jsonb_build_object(
        'id', task.id,
        'key', 'task:' || task.id::text,
        'kind', 'task',
        'occurredAt', task.created_at,
        'title', task.title,
        'detail', task.priority || ' · estado actual: ' || case
          when task.completed_at is null then 'pending'
          else 'completed'
        end,
        'status', 'created',
        'invoiceId', task.invoice_id
      )
    from public.collection_tasks task
    join public.invoices invoice
      on invoice.id = task.invoice_id
      and invoice.organization_id = task.organization_id
    where task.organization_id = current_org_id
      and invoice.client_id = requested_client_id

    union all

    select
      evaluation.created_at,
      'credit_evaluation:' || evaluation.id::text,
      jsonb_build_object(
        'id', evaluation.id,
        'key', 'credit_evaluation:' || evaluation.id::text,
        'kind', 'credit_evaluation',
        'occurredAt', evaluation.created_at,
        'title', 'Evaluación de crédito',
        'detail', evaluation.rationale,
        'status', evaluation.decision,
        'amount', evaluation.requested_amount,
        'currency', evaluation.currency
      )
    from public.credit_evaluations evaluation
    where evaluation.organization_id = current_org_id
      and evaluation.client_id = requested_client_id
  ),
  page_plus_one as not materialized (
    select occurred_at, event_key, payload
    from activities
    where cursor_occurred_at is null
      or (occurred_at, event_key) < (cursor_occurred_at, cursor_key)
    order by occurred_at desc, event_key desc
    limit page_size + 1
  ),
  visible as not materialized (
    select occurred_at, event_key, payload
    from page_plus_one
    order by occurred_at desc, event_key desc
    limit page_size
  )
  select jsonb_build_object(
    'items',
    coalesce(
      (
        select jsonb_agg(payload order by occurred_at desc, event_key desc)
        from visible
      ),
      '[]'::jsonb
    ),
    'hasMore', (select count(*) > page_size from page_plus_one),
    'nextCursor', case
      when (select count(*) > page_size from page_plus_one)
      then (
        select jsonb_build_object(
          'occurredAt', occurred_at,
          'key', event_key
        )
        from visible
        order by occurred_at, event_key
        limit 1
      )
      else null
    end
  )
  into response;

  return response;
end;
$$;

revoke all on function public.client_activity_page(
  uuid, timestamptz, text, integer
) from public, anon;
grant execute on function public.client_activity_page(
  uuid, timestamptz, text, integer
) to authenticated;
