import { describe, expect, it } from "vitest";
import {
  analyzeMigrations,
  verifyTenantIsolationTables,
  type MigrationSource,
} from "./verify-tenant-isolation-tables";

function migrations(entries: Record<string, string>): MigrationSource[] {
  return Object.entries(entries).map(([name, content]) => ({ name, content }));
}

describe("inventario de tablas tenant-scoped", () => {
  it("pasa cuando toda tabla con organization_id está registrada y con RLS", () => {
    const inventory = analyzeMigrations(
      migrations({
        "001_initial.sql": `
          create table public.clients (
            id uuid primary key,
            organization_id uuid not null references public.organizations (id)
          );
          alter table public.clients enable row level security;
        `,
      }),
    );
    const result = verifyTenantIsolationTables(inventory, ["clients"]);
    expect(result).toMatchObject({
      detected: ["clients"],
      missing: [],
      stale: [],
      rlsDisabled: [],
      failures: [],
    });
  });

  it("falla cuando una tabla con organization_id no está registrada", () => {
    const inventory = analyzeMigrations(
      migrations({
        "001_initial.sql": `
          create table public.clients (
            id uuid primary key,
            organization_id uuid not null
          );
          alter table public.clients enable row level security;
        `,
        "002_late.sql": `
          create table if not exists public.payment_links (
            id uuid primary key,
            organization_id uuid not null
          );
          alter table public.payment_links enable row level security;
        `,
      }),
    );
    const result = verifyTenantIsolationTables(inventory, ["clients"]);
    expect(result.missing).toEqual(["payment_links"]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toContain("payment_links");
  });

  it("falla cuando la lista contiene tablas que ya no existen", () => {
    const inventory = analyzeMigrations(
      migrations({
        "001_initial.sql": `
          create table public.clients (
            id uuid primary key,
            organization_id uuid not null
          );
          alter table public.clients enable row level security;
        `,
      }),
    );
    const result = verifyTenantIsolationTables(inventory, [
      "clients",
      "legacy_table",
    ]);
    expect(result.stale).toEqual(["legacy_table"]);
    expect(result.failures[0]).toContain("legacy_table");
    expect(result.failures[0]).toContain("obsoleta");
  });

  it("falla cuando una tabla tenant-scoped no habilita RLS en ninguna migración", () => {
    const inventory = analyzeMigrations(
      migrations({
        "001_initial.sql": `
          create table public.clients (
            id uuid primary key,
            organization_id uuid not null
          );
        `,
      }),
    );
    const result = verifyTenantIsolationTables(inventory, ["clients"]);
    expect(result.rlsDisabled).toEqual(["clients"]);
    expect(result.failures[0]).toContain("row level security");
  });

  it("excluye tablas private salvo que estén registradas", () => {
    const inventory = analyzeMigrations(
      migrations({
        "001_internal.sql": `
          create table private.tenant_isolation_evidence (
            id uuid primary key,
            organization_id uuid not null
          );
          alter table private.tenant_isolation_evidence enable row level security;
        `,
      }),
    );
    expect(
      verifyTenantIsolationTables(inventory, []).failures,
    ).toEqual([]);
    const registered = verifyTenantIsolationTables(inventory, [
      "tenant_isolation_evidence",
    ]);
    expect(registered.detected).toEqual(["tenant_isolation_evidence"]);
    expect(registered.failures).toEqual([]);
  });
});
