import { describe, expect, it } from "vitest";
import {
  analyzeMigration,
  GRANDFATHERED_THROUGH,
  verifyTenantDerivation,
  type MigrationSource,
} from "./verify-tenant-derivation";

// Frontera de fixtures: coincide con la real para legibilidad, pero los tests
// no dependen del repo (ese chequeo lo hace el main con tsx).
const FRONTIER = GRANDFATHERED_THROUGH;
const BEFORE_FRONTIER = "202607300001_tax_document_cursor_page.sql";
const AFTER_FRONTIER = "202608010001_next_migration.sql";

function migrations(entries: Record<string, string>): MigrationSource[] {
  return Object.entries(entries).map(([name, content]) => ({ name, content }));
}

describe("gate de derivación de tenant (ADR 0061)", () => {
  it("falla cuando una política RLS usa auth.uid() directamente", () => {
    const [usage] = analyzeMigration({
      name: AFTER_FRONTIER,
      content: `
        create policy "members read own rows"
          on public.workspace_notification_states for select to authenticated
          using (
            organization_id = public.current_organization_id()
            and user_id = auth.uid()
          );
      `,
    });
    expect(usage.classification).toBe("prohibited");
    expect(usage.reason).toContain("members read own rows");
    expect(usage.line).toBe(6);
    expect(usage.snippet).toContain("user_id = auth.uid()");
  });

  it("falla cuando una migración posterior a la frontera tiene política prohibida", () => {
    const report = verifyTenantDerivation(
      migrations({
        [FRONTIER]: `-- frontera de grandfathering`,
        [AFTER_FRONTIER]: `
          create policy "p" on public.t for select using (user_id = auth.uid());
        `,
      }),
    );
    expect(report.grandfatheredThrough).toBe(FRONTIER);
    expect(report.scanned).toEqual([AFTER_FRONTIER]);
    expect(report.prohibited).toHaveLength(1);
    expect(report.failures).toHaveLength(1);
    expect(report.failures[0]).toContain("PROHIBIDO");
    expect(report.failures[0]).toContain(AFTER_FRONTIER);
  });

  it("falla cuando auth.uid() se compara contra organization_id", () => {
    const [usage] = analyzeMigration({
      name: AFTER_FRONTIER,
      content: `
        create or replace function public.tenant_id()
        returns uuid language sql stable as $$
          select p.organization_id from public.profiles p
          where p.organization_id = auth.uid()
        $$;
      `,
    });
    expect(usage.classification).toBe("prohibited");
  });

  it("permite la captura del actor para auditoría (current_actor_id)", () => {
    const report = verifyTenantDerivation(
      migrations({
        [FRONTIER]: `-- frontera`,
        [AFTER_FRONTIER]: `
          create or replace function public.cancel_invoice(id uuid)
          returns void
          language plpgsql
          security definer
          set search_path = public
          as $$
          declare
            current_actor_id uuid := auth.uid();
          begin
            insert into public.audit_log (actor_id) values (current_actor_id);
          end;
          $$;
        `,
      }),
    );
    expect(report.usages).toHaveLength(1);
    expect(report.allowed).toHaveLength(1);
    expect(report.allowed[0].reason).toContain("current_actor_id");
    expect(report.failures).toEqual([]);
  });

  it("permite redefinir las funciones canónicas de tenant", () => {
    const report = verifyTenantDerivation(
      migrations({
        [FRONTIER]: `-- frontera`,
        [AFTER_FRONTIER]: `
          create or replace function public.current_organization_id()
          returns uuid language sql stable security definer as $$
            select organization_id from public.profiles where id = auth.uid()
          $$;
          create or replace function current_member_role()
          returns text language sql stable as $$
            select role from public.profiles where id = auth.uid()
          $$;
        `,
      }),
    );
    expect(report.usages).toHaveLength(2);
    expect(report.allowed).toHaveLength(2);
    expect(report.failures).toEqual([]);
  });

  it("permite definir la función canónica de identidad del actor", () => {
    const report = verifyTenantDerivation(
      migrations({
        [FRONTIER]: `-- frontera`,
        [AFTER_FRONTIER]: `
          create or replace function public.current_profile_id()
          returns uuid
          language sql
          stable
          security definer
          set search_path = public
          as $$
            select auth.uid()
          $$;
        `,
      }),
    );
    expect(report.usages).toHaveLength(1);
    expect(report.allowed).toHaveLength(1);
    expect(report.allowed[0].reason).toContain("current_profile_id");
    expect(report.failures).toEqual([]);
  });

  it("marca como revisión los usos ambiguos y falla", () => {
    const report = verifyTenantDerivation(
      migrations({
        [FRONTIER]: `-- frontera`,
        [AFTER_FRONTIER]: `
          create or replace function public.daily_metrics()
          returns void
          language plpgsql
          security definer
          set search_path = public
          as $$
          declare
            current_user_id uuid := auth.uid();
          begin
            if auth.uid() is null then raise exception 'Sesión requerida.'; end if;
          end;
          $$;
        `,
      }),
    );
    expect(report.prohibited).toEqual([]);
    expect(report.review).toHaveLength(2);
    expect(report.failures).toHaveLength(2);
    expect(report.failures[0]).toContain("REQUIERE REVISIÓN");
    expect(report.failures[0]).toContain("current_user_id");
    expect(report.failures[1]).toContain("guardia de sesión");
  });

  it("ignora la frontera y las migraciones anteriores (grandfathered)", () => {
    const report = verifyTenantDerivation(
      migrations({
        [BEFORE_FRONTIER]: `
          create policy "legacy" on public.t for select using (id = auth.uid());
        `,
        [FRONTIER]: `
          create or replace function public.current_organization_id()
          returns uuid language sql stable as $$
            select organization_id from public.profiles where id = auth.uid()
          $$;
        `,
        [AFTER_FRONTIER]: `select 1;`,
      }),
    );
    expect(report.scanned).toEqual([AFTER_FRONTIER]);
    expect(report.usages).toEqual([]);
    expect(report.failures).toEqual([]);
  });

  it("detecta auth.uid() en políticas creadas vía SQL dinámico", () => {
    const report = verifyTenantDerivation(
      migrations({
        [FRONTIER]: `-- frontera`,
        [AFTER_FRONTIER]: `
          do $migration$
          begin
            execute $sql$
              create policy "members receive broadcasts"
              on realtime.messages for select to authenticated
              using (
                exists (
                  select 1 from public.profiles profile
                  where profile.id = auth.uid()
                )
              )
            $sql$;
          end
          $migration$;
        `,
      }),
    );
    expect(report.prohibited).toHaveLength(1);
    expect(report.prohibited[0].reason).toContain("members receive broadcasts");
    expect(report.prohibited[0].reason).toContain("profiles");
    expect(report.failures).toHaveLength(1);
  });
});
