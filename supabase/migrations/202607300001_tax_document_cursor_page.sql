-- migration-mode: expand
-- description: Página tributaria autoritativa con cursor estable y aislamiento.

create or replace function public.tax_document_page_v1(
  cursor_created_at timestamptz default null,
  cursor_id uuid default null,
  page_size integer default 20
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  bounded_size integer;
  result jsonb;
begin
  if current_org_id is null then
    raise exception 'Se requiere una organización activa.'
      using errcode = '28000';
  end if;
  if (cursor_created_at is null) <> (cursor_id is null) then
    raise exception 'El cursor tributario está incompleto.'
      using errcode = '22023';
  end if;
  bounded_size := least(100, greatest(1, coalesce(page_size, 20)));

  with candidate as (
    select staged.*
    from public.tax_documents_staging staged
    where staged.organization_id = current_org_id
      and staged.status = 'pending'
      and (
        cursor_created_at is null
        or (staged.created_at, staged.id) < (cursor_created_at, cursor_id)
      )
    order by staged.created_at desc, staged.id desc
    limit bounded_size + 1
  ),
  visible as (
    select *
    from candidate
    order by created_at desc, id desc
    limit bounded_size
  ),
  page_meta as (
    select
      (select count(*) from candidate) > bounded_size as has_more,
      (select row_to_json(last_row)
       from (
         select created_at as "createdAt", id
         from visible
         order by created_at, id
         limit 1
       ) last_row) as next_cursor
  )
  select jsonb_build_object(
    'items',
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'providerKey', provider_key,
        'externalId', external_id,
        'clientTaxId', client_tax_id,
        'number', number,
        'issuedAt', issued_at,
        'dueAt', due_at,
        'amount', amount,
        'currency', currency,
        'status', status,
        'importedInvoiceId', imported_invoice_id,
        'reviewedAt', reviewed_at,
        'rejectionReason', rejection_reason,
        'createdAt', created_at
      ) order by created_at desc, id desc)
      from visible
    ), '[]'::jsonb),
    'hasMore', page_meta.has_more,
    'nextCursor', case
      when page_meta.has_more then to_jsonb(page_meta.next_cursor)
      else null
    end
  )
  into result
  from page_meta;

  return result;
end;
$$;

revoke all on function public.tax_document_page_v1(
  timestamptz, uuid, integer
) from public, anon;
grant execute on function public.tax_document_page_v1(
  timestamptz, uuid, integer
) to authenticated;

insert into public.feature_flags (organization_id, key, enabled)
select null, capability, true
from unnest(array[
  'dashboard', 'portfolio', 'clients', 'commercial', 'messages',
  'operations', 'portal', 'automation', 'analytics', 'vision', 'settings'
]) as capability
on conflict (organization_id, key) do nothing;

create or replace function public.organization_capabilities_v1()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with capability(key) as (
    select unnest(array[
      'dashboard', 'portfolio', 'clients', 'commercial', 'messages',
      'operations', 'portal', 'automation', 'analytics', 'vision', 'settings'
    ])
  ),
  effective as (
    select
      capability.key,
      case
        when organization_flag.id is not null then organization_flag.enabled
        when not coalesce(global_flag.enabled, false) then false
        when jsonb_typeof(global_flag.config->'rolloutPercentage') = 'number'
          then mod(
            abs(hashtext(public.current_organization_id()::text)::bigint),
            100
          ) < least(
            100,
            greatest(0, (global_flag.config->>'rolloutPercentage')::integer)
          )
        else true
      end as enabled
    from capability
    left join public.feature_flags global_flag
      on global_flag.organization_id is null
      and global_flag.key = capability.key
      and (global_flag.starts_at is null or global_flag.starts_at <= now())
      and (global_flag.ends_at is null or global_flag.ends_at > now())
    left join public.feature_flags organization_flag
      on organization_flag.organization_id = public.current_organization_id()
      and organization_flag.key = capability.key
      and (organization_flag.starts_at is null or organization_flag.starts_at <= now())
      and (organization_flag.ends_at is null or organization_flag.ends_at > now())
  )
  select coalesce(jsonb_agg(key order by key) filter (where enabled), '[]'::jsonb)
  from effective
$$;

revoke all on function public.organization_capabilities_v1()
from public, anon;
grant execute on function public.organization_capabilities_v1()
to authenticated;
