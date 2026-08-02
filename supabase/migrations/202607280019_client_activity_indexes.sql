-- migration-mode: expand

create index if not exists invoices_client_activity_idx
  on public.invoices (organization_id, client_id, created_at desc, id desc)
  where deleted_at is null;
create index if not exists payments_activity_idx
  on public.payments (organization_id, paid_at desc, id desc, invoice_id);
create index if not exists payment_promises_activity_idx
  on public.payment_promises
    (organization_id, created_at desc, id desc, invoice_id);
create index if not exists message_events_client_activity_idx
  on public.message_events
    (organization_id, client_id, created_at desc, id desc);
create index if not exists invoice_disputes_activity_idx
  on public.invoice_disputes
    (organization_id, created_at desc, id desc, invoice_id);
create index if not exists collection_tasks_activity_idx
  on public.collection_tasks
    (organization_id, created_at desc, id desc, invoice_id);
create index if not exists credit_evaluations_client_activity_idx
  on public.credit_evaluations
    (organization_id, client_id, created_at desc, id desc);
