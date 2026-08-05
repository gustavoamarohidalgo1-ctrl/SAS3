import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseDataModel,
  renderDataModelDocs,
} from "./generate-data-model-docs";

const migrationsDir = join(process.cwd(), "supabase", "migrations");

describe("data model docs", () => {
  it("es determinista y cubre toda la cadena de migraciones", () => {
    const first = renderDataModelDocs(parseDataModel(migrationsDir));
    const second = renderDataModelDocs(parseDataModel(migrationsDir));
    expect(first).toEqual(second);
    expect(first).toContain("54 migraciones");
  });

  it("inventaria todas las tablas con sus políticas RLS", () => {
    const model = parseDataModel(migrationsDir);
    expect(model.tables).toHaveLength(179);
    expect(
      model.tables.reduce((sum, table) => sum + table.policies, 0),
    ).toBe(161);
  });

  it("documenta columnas reales sin fragmentos de restricciones", () => {
    const model = parseDataModel(migrationsDir);
    const organizations = model.tables.find(
      (table) => table.schema === "public" && table.name === "organizations",
    );
    expect(organizations).toMatchObject({ rlsEnabled: true });
    expect(organizations?.columns.map((column) => column.name)).toEqual(
      expect.arrayContaining(["id", "name", "country_code", "tax_id"]),
    );
    for (const table of model.tables) {
      for (const column of table.columns) {
        expect(column.name).toMatch(/^[a-z_0-9]+$/);
        expect(["and", "or", "is", "not", "null"]).not.toContain(column.name);
        expect(column.type.length).toBeGreaterThan(0);
      }
    }
  });

  it("agrupa las áreas de dominio declaradas en el documento", () => {
    const markdown = renderDataModelDocs(parseDataModel(migrationsDir));
    expect(markdown).toContain("## Tenencia e identidad");
    expect(markdown).toContain("## Cartera, clientes y cobranza");
    expect(markdown).toContain("## Mensajería y consentimiento");
    expect(markdown).toContain("## Banca e integraciones tributarias");
    expect(markdown).toContain("## Plataforma y evidencia operativa");
    expect(markdown).toContain("## Suscripciones y planes");
    expect(markdown).toContain("## Operación comercial");
    expect(markdown).toContain("### `public.country_packs`");
    expect(markdown).toContain("### `public.invoices`");
  });
});
