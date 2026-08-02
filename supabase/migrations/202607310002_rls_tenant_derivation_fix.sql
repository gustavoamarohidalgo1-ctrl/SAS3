-- migration-mode: expand
-- description: Corrige las 3 derivaciones de tenant prohibidas preexistentes (ADR 0061) vía funciones canónicas y centraliza la identidad del actor en public.current_profile_id().

-- Función canónica de identidad del actor. Las políticas RLS que filtran
-- "solo lo propio" (user_id, salesperson_id) NO derivan tenant, pero el
-- ADR 0061 exige que toda lectura de auth.uid() en políticas pase por una
-- función canónica security definer: la derivación de organización/rol ya
-- pasa por current_organization_id()/current_member_role() y la identidad
-- del actor queda centralizada aquí.
create or replace function public.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid()
$$;

-- (1) 202607280014: la política de broadcast derivaba la organización desde
-- auth.uid() vía profiles. Ahora deriva de public.current_organization_id().
-- Se instala solo cuando la extensión Realtime está presente (los tests
-- PostgreSQL puros no la cargan), igual que en la migración original.
do $migration$
begin
  if to_regclass('realtime.messages') is not null then
    execute $sql$
      drop policy if exists "members receive organization broadcasts"
      on realtime.messages
    $sql$;
    execute $sql$
      create policy "members receive organization broadcasts"
      on realtime.messages for select to authenticated
      using (
        realtime.topic() =
          'organization:' || public.current_organization_id()::text
      )
    $sql$;
  end if;
end
$migration$;

-- (2) 202607280021: filtro "solo lo propio" sobre user_id; no deriva tenant
-- pero viola la letra de la regla. Delega la identidad del actor en
-- public.current_profile_id().
drop policy if exists "members read own notification states"
  on public.workspace_notification_states;
create policy "members read own notification states"
  on public.workspace_notification_states for select to authenticated
  using (
    organization_id = public.current_organization_id()
    and user_id = public.current_profile_id()
  );

-- (3) 202607280025: mismo tratamiento para el filtro por salesperson_id.
drop policy if exists "authorized members read secure documents"
  on public.secure_documents;
create policy "authorized members read secure documents"
on public.secure_documents for select to authenticated
using (
  organization_id = public.current_organization_id()
  and (
    public.current_member_role() in ('owner', 'admin', 'collector')
    or (
      public.current_member_role() = 'sales'
      and kind <> 'privacy_export'
      and exists (
        select 1 from public.clients client
        where client.id = secure_documents.client_id
          and client.organization_id = secure_documents.organization_id
          and client.salesperson_id = public.current_profile_id()
      )
    )
  )
  and (
    kind <> 'privacy_export'
    or public.current_member_role() in ('owner', 'admin')
  )
);

-- Casos en revisión de 202607280021:22,25 (separación de funciones en la
-- aprobación de pedidos): no derivan tenant, comparan al creador con el
-- actor actual. Se reescribe capturando el actor una sola vez en
-- current_actor_id, el patrón de auditoría permitido por el gate; la
-- semántica del control es idéntica.
create or replace function private.enforce_sales_order_approval_policy()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  current_actor_id uuid := auth.uid();
begin
  if old.status = 'pending_approval' and new.status = 'approved' then
    perform private.require_administrator_aal2();
    if new.created_by = current_actor_id and exists (
      select 1 from public.profiles profile
      where profile.organization_id = new.organization_id
        and profile.id <> current_actor_id
        and profile.role in ('owner', 'admin')
    ) then
      raise exception using errcode = 'CCFOR',
        message = 'El creador no puede aprobar su propio pedido.';
    end if;
  end if;
  return new;
end;
$$;
