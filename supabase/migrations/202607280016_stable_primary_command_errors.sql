-- migration-mode: expand
-- Translate legacy command exceptions at the database boundary. The renamed
-- implementations remain private so callers only observe the stable contract.

create or replace function public.raise_command_domain_error(
  original_state text,
  original_message text
)
returns void
language plpgsql
volatile
set search_path = public
as $$
declare
  mapped_state text;
begin
  if original_state in ('CCMFA', 'CCFOR', 'CC404', 'CCIDM', 'CCVAL') then
    raise exception using errcode = original_state, message = original_message;
  end if;
  mapped_state := case
    when original_state = '42501' and original_message ~* 'MFA'
      then 'CCMFA'
    when original_message ~* '^(El rol|Solo administradores)'
      then 'CCFOR'
    when original_message ~* '(no pertenece|no existe|no admite)'
      then 'CC404'
    when original_message ~* 'clave idempotente fue usada'
      then 'CCIDM'
    when original_state in ('P0001', '23503', '23514', '22P02')
      then 'CCVAL'
    else null
  end;
  if mapped_state is null then
    raise exception using errcode = original_state, message = original_message;
  end if;
  raise exception using errcode = mapped_state, message = original_message;
end;
$$;

revoke all on function public.raise_command_domain_error(text, text)
from public, anon, authenticated;

alter function public.create_invoice(
  uuid, text, date, date, text, numeric, text
) rename to create_invoice_legacy_20260728;
revoke all on function public.create_invoice_legacy_20260728(
  uuid, text, date, date, text, numeric, text
) from public, anon, authenticated;

create function public.create_invoice(
  client_id uuid,
  number text,
  issued_at date,
  due_at date,
  currency text,
  amount numeric,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  original_state text;
  original_message text;
begin
  return public.create_invoice_legacy_20260728(
    client_id, number, issued_at, due_at, currency, amount, idempotency_key
  );
exception when others then
  get stacked diagnostics
    original_state = returned_sqlstate,
    original_message = message_text;
  perform public.raise_command_domain_error(original_state, original_message);
  return null;
end;
$$;

revoke all on function public.create_invoice(
  uuid, text, date, date, text, numeric, text
) from public, anon;
grant execute on function public.create_invoice(
  uuid, text, date, date, text, numeric, text
) to authenticated;

alter function public.register_payment(
  uuid, numeric, text, text, text, text
) rename to register_payment_legacy_20260728;
revoke all on function public.register_payment_legacy_20260728(
  uuid, numeric, text, text, text, text
) from public, anon, authenticated;

create function public.register_payment(
  invoice_id uuid,
  amount numeric,
  currency text,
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
  original_state text;
  original_message text;
begin
  return public.register_payment_legacy_20260728(
    invoice_id, amount, currency, method, reference, idempotency_key
  );
exception when others then
  get stacked diagnostics
    original_state = returned_sqlstate,
    original_message = message_text;
  perform public.raise_command_domain_error(original_state, original_message);
  return null;
end;
$$;

revoke all on function public.register_payment(
  uuid, numeric, text, text, text, text
) from public, anon;
grant execute on function public.register_payment(
  uuid, numeric, text, text, text, text
) to authenticated;

alter function public.register_payment_promise(
  uuid, date, numeric, text, text, text
) rename to register_payment_promise_legacy_20260728;
revoke all on function public.register_payment_promise_legacy_20260728(
  uuid, date, numeric, text, text, text
) from public, anon, authenticated;

create function public.register_payment_promise(
  invoice_id uuid,
  promised_for date,
  promised_amount numeric,
  currency text,
  note text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  original_state text;
  original_message text;
begin
  return public.register_payment_promise_legacy_20260728(
    invoice_id, promised_for, promised_amount, currency, note, idempotency_key
  );
exception when others then
  get stacked diagnostics
    original_state = returned_sqlstate,
    original_message = message_text;
  perform public.raise_command_domain_error(original_state, original_message);
  return null;
end;
$$;

revoke all on function public.register_payment_promise(
  uuid, date, numeric, text, text, text
) from public, anon;
grant execute on function public.register_payment_promise(
  uuid, date, numeric, text, text, text
) to authenticated;
