-- migration-mode: expand

create or replace function public.weekly_value_report(
  requested_as_of date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  organization_currency text;
  organization_timezone text;
  window_end date;
  window_start date;
  window_start_at timestamptz;
  window_end_at timestamptz;
  recovered numeric(18, 4);
  paid_invoices integer;
  kept_promises integer;
  broken_promises integer;
  completed_tasks integer;
begin
  if current_org_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  select currency, timezone
  into organization_currency, organization_timezone
  from public.organizations
  where id = current_org_id;
  window_end := coalesce(
    requested_as_of,
    (clock_timestamp() at time zone organization_timezone)::date
  );
  window_start := window_end - 6;
  window_start_at := window_start::timestamp at time zone organization_timezone;
  window_end_at := (window_end + 1)::timestamp at time zone organization_timezone;

  select coalesce(sum(payment.amount), 0),
         count(distinct payment.invoice_id)
  into recovered, paid_invoices
  from public.payments payment
  where payment.organization_id = current_org_id
    and payment.paid_at >= window_start_at
    and payment.paid_at < window_end_at;

  select count(*) filter (where promise.kept is true),
         count(*) filter (where promise.kept is false)
  into kept_promises, broken_promises
  from public.payment_promises promise
  where promise.organization_id = current_org_id
    and promise.promised_for between window_start and window_end
    and promise.kept is not null;

  select count(*)
  into completed_tasks
  from public.collection_tasks task
  where task.organization_id = current_org_id
    and task.completed_at is not null
    and task.completed_at >= window_start_at
    and task.completed_at < window_end_at;

  return jsonb_build_object(
    'currency', organization_currency,
    'windowStart', window_start,
    'windowEnd', window_end,
    'recoveredAmount', recovered,
    'paidInvoiceCount', paid_invoices,
    'keptPromises', kept_promises,
    'brokenPromises', broken_promises,
    'promiseReliability', case
      when kept_promises + broken_promises = 0 then null
      else round(100.0 * kept_promises / (kept_promises + broken_promises))
    end,
    'completedTasks', completed_tasks
  );
end;
$$;

revoke all on function public.weekly_value_report(date) from public, anon;
grant execute on function public.weekly_value_report(date) to authenticated;

create index if not exists payment_promises_weekly_value_idx
  on public.payment_promises (organization_id, promised_for, kept);
create index if not exists collection_tasks_weekly_value_idx
  on public.collection_tasks (organization_id, completed_at)
  where completed_at is not null;
