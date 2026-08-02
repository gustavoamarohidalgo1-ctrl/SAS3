-- migration-mode: expand
-- description: Métricas de efectividad y recuperación atribuible.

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
  attributable_recovered numeric(18, 4);
  collection_days integer;
  baseline_days integer;
  promise_kept_rate numeric;
  effectiveness numeric;
begin
  if current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  select currency, timezone, (now() at time zone timezone)::date
  into organization_currency, organization_timezone, organization_today
  from public.organizations where id = current_org_id;

  select
    count(*) filter (where status in ('pending', 'promised'))::integer
      as open_count,
    coalesce(sum(outstanding_amount) filter (
      where status in ('pending', 'promised')), 0) as portfolio,
    count(*) filter (
      where status in ('pending', 'promised')
        and due_at < organization_today)::integer as overdue_count,
    coalesce(sum(outstanding_amount) filter (
      where status in ('pending', 'promised')
        and due_at < organization_today), 0) as overdue_amount
  into invoice_totals
  from public.invoices
  where organization_id = current_org_id and deleted_at is null;

  select
    count(*) filter (where p.kept is null)::integer as active_count,
    coalesce(sum(p.promised_amount) filter (where p.kept is null), 0)
      as active_amount,
    coalesce(
      round(100.0 * count(*) filter (where p.kept is true)
        / nullif(count(*) filter (where p.kept is not null), 0), 1),
      0
    ) as kept_rate
  into promise_totals
  from public.payment_promises p
  where p.organization_id = current_org_id;
  promise_kept_rate := promise_totals.kept_rate;

  select
    coalesce(sum(payment.amount), 0),
    coalesce(sum(payment.amount) filter (
      where (payment.paid_at at time zone organization_timezone)::date
        >= date_trunc('month', organization_today)::date
    ), 0),
    coalesce(sum(payment.amount) filter (
      where (payment.paid_at at time zone organization_timezone)::date
        >= date_trunc('month', organization_today)::date
      and (
        exists (
          select 1 from public.collection_tasks task
          where task.organization_id = payment.organization_id
            and task.invoice_id = payment.invoice_id
            and task.completed_at between
              payment.paid_at - interval '30 days' and payment.paid_at
        )
        or exists (
          select 1 from public.message_events message
          where message.organization_id = payment.organization_id
            and message.invoice_id = payment.invoice_id
            and message.direction = 'outbound'
            and coalesce(message.sent_at, message.created_at) between
              payment.paid_at - interval '30 days' and payment.paid_at
        )
      )
    ), 0)
  into recovered_total, recovered_this_month, attributable_recovered
  from public.payments payment
  where payment.organization_id = current_org_id;

  select coalesce(round(avg(greatest(0, paid.last_paid - invoice.issued_at))), 0),
    coalesce(round(avg(greatest(0, paid.last_paid - invoice.issued_at))
      filter (
        where paid.last_paid < date_trunc('month', organization_today)::date
          and paid.last_paid >=
            date_trunc('month', organization_today)::date - 90
      )), 0)
  into collection_days, baseline_days
  from public.invoices invoice
  join (
    select invoice_id, max(paid_at)::date as last_paid
    from public.payments where organization_id = current_org_id
    group by invoice_id
  ) paid on paid.invoice_id = invoice.id
  where invoice.organization_id = current_org_id
    and invoice.deleted_at is null and invoice.status = 'paid';

  effectiveness := case
    when recovered_this_month + invoice_totals.overdue_amount = 0 then 100
    else round(
      100.0 * recovered_this_month /
      (recovered_this_month + invoice_totals.overdue_amount), 1
    )
  end;
  return jsonb_build_object(
    'currency', organization_currency,
    'openInvoiceCount', invoice_totals.open_count,
    'portfolio', invoice_totals.portfolio,
    'overdueInvoiceCount', invoice_totals.overdue_count,
    'overdueAmount', invoice_totals.overdue_amount,
    'recovered', recovered_total,
    'recoveredThisMonth', recovered_this_month,
    'attributableRecovered', attributable_recovered,
    'activePromiseCount', promise_totals.active_count,
    'activePromiseAmount', promise_totals.active_amount,
    'promiseKeptRate', promise_kept_rate,
    'collectionEffectiveness', effectiveness,
    'averageCollectionDays', collection_days,
    'baselineCollectionDays', baseline_days,
    'computedAt', clock_timestamp()
  );
end;
$$;

revoke all on function public.portfolio_summary() from public, anon;
grant execute on function public.portfolio_summary() to authenticated;
