-- migration-mode: expand
-- description: Recuperación mensual autoritativa según la zona del tenant.

create or replace function public.portfolio_summary()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  organization_currency text;
  organization_timezone text;
  organization_today date;
  invoice_totals record;
  promise_totals record;
  recovered_total numeric(18, 4);
  recovered_this_month numeric(18, 4);
  collection_days integer;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;

  select currency, timezone, (now() at time zone timezone)::date
  into organization_currency, organization_timezone, organization_today
  from public.organizations
  where id = current_org_id;

  select
    count(*) filter (
      where status in ('pending', 'promised')
    )::integer as open_count,
    coalesce(sum(outstanding_amount) filter (
      where status in ('pending', 'promised')
    ), 0) as portfolio,
    count(*) filter (
      where status in ('pending', 'promised')
        and due_at < organization_today
    )::integer as overdue_count,
    coalesce(sum(outstanding_amount) filter (
      where status in ('pending', 'promised')
        and due_at < organization_today
    ), 0) as overdue_amount
  into invoice_totals
  from public.invoices
  where organization_id = current_org_id
    and deleted_at is null;

  select
    count(*)::integer as active_count,
    coalesce(sum(p.promised_amount), 0) as active_amount
  into promise_totals
  from public.payment_promises p
  join public.invoices i
    on i.id = p.invoice_id
   and i.organization_id = p.organization_id
  where p.organization_id = current_org_id
    and p.kept is null
    and i.deleted_at is null
    and i.status in ('pending', 'promised');

  select
    coalesce(sum(amount), 0),
    coalesce(sum(amount) filter (
      where (paid_at at time zone organization_timezone)::date
          >= date_trunc('month', organization_today)::date
        and (paid_at at time zone organization_timezone)::date < (
          date_trunc('month', organization_today) + interval '1 month'
        )::date
    ), 0)
  into recovered_total, recovered_this_month
  from public.payments
  where organization_id = current_org_id;

  select coalesce(
    round(avg(greatest(0, paid.last_paid - i.issued_at))),
    0
  )::integer
  into collection_days
  from public.invoices i
  join (
    select invoice_id, max(paid_at)::date as last_paid
    from public.payments
    where organization_id = current_org_id
    group by invoice_id
  ) paid on paid.invoice_id = i.id
  where i.organization_id = current_org_id
    and i.deleted_at is null
    and i.status = 'paid';

  return jsonb_build_object(
    'currency', organization_currency,
    'openInvoiceCount', invoice_totals.open_count,
    'portfolio', invoice_totals.portfolio,
    'overdueInvoiceCount', invoice_totals.overdue_count,
    'overdueAmount', invoice_totals.overdue_amount,
    'recovered', recovered_total,
    'recoveredThisMonth', recovered_this_month,
    'activePromiseCount', promise_totals.active_count,
    'activePromiseAmount', promise_totals.active_amount,
    'averageCollectionDays', collection_days,
    'computedAt', clock_timestamp()
  );
end;
$$;

revoke all on function public.portfolio_summary() from public, anon;
grant execute on function public.portfolio_summary() to authenticated;
