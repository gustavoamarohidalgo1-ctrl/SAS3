-- migration-mode: expand
-- Repair PL/pgSQL block labels left behind when the guarded
-- command migration renamed the original implementations. PostgreSQL preserves
-- the function source verbatim on rename, so qualified parameter references
-- continued to point at the old names and failed only at execution time.
do $$
declare
  definition text;
begin
  select pg_get_functiondef(
    'public.create_invoice_legacy_20260728(uuid,text,date,date,text,numeric,text)'
      ::regprocedure
  ) into definition;
  execute replace(
    definition,
    'create_invoice.',
    'create_invoice_legacy_20260728.'
  );

  select pg_get_functiondef(
    'public.register_payment_legacy_20260728(uuid,numeric,text,text,text,text)'
      ::regprocedure
  ) into definition;
  execute replace(
    definition,
    'register_payment.',
    'register_payment_legacy_20260728.'
  );

  select pg_get_functiondef(
    'public.register_payment_promise_legacy_20260728(uuid,date,numeric,text,text,text)'
      ::regprocedure
  ) into definition;
  execute replace(
    definition,
    'register_payment_promise.',
    'register_payment_promise_legacy_20260728.'
  );
end;
$$;
