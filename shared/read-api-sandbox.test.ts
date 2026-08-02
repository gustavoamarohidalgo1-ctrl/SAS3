import { describe, expect, it } from "vitest";
import {
  parseReadApiRequest,
  toPublicReadApiData,
} from "./read-api-contract";
import { createSandboxReadApiData } from "./read-api-sandbox";

const now = new Date("2026-07-27T12:00:00Z");

function sandbox(url: string, currency = "PEN") {
  const call = parseReadApiRequest(new URL(url));
  return toPublicReadApiData(
    call.resource,
    createSandboxReadApiData(call, currency, now),
  ) as Record<string, unknown>;
}

describe("read API sandbox", () => {
  it("publica un resumen sintético con moneda regional explícita", () => {
    expect(sandbox("https://api.test/v1/portfolio", "MXN")).toMatchObject({
      sandbox: true,
      currency: "MXN",
      portfolio: 18500,
      computedAt: now.toISOString(),
    });
  });

  it("pagina facturas mediante el mismo cursor opaco que producción", () => {
    const first = sandbox(
      "https://api.test/v1/invoices?pageSize=1",
    ) as { items: Array<{ id: string }>; nextCursor: string };
    const second = sandbox(
      `https://api.test/v1/invoices?pageSize=1&cursor=${first.nextCursor}`,
    ) as { items: Array<{ id: string }> };

    expect(first.items).toHaveLength(1);
    expect(typeof first.nextCursor).toBe("string");
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).not.toBe(first.items[0].id);
  });

  it("aplica búsqueda y estado sin devolver datos externos", () => {
    const overdue = sandbox(
      "https://api.test/v1/invoices?status=overdue&search=servicios",
    ) as { items: Array<{ number: string; client: { name: string } }> };

    expect(overdue.items).toHaveLength(1);
    expect(overdue.items[0]).toMatchObject({
      number: "DEMO-F001-0001",
      client: { name: "Servicios Ficticios del Norte" },
    });
    expect(JSON.stringify(overdue)).not.toMatch(
      /API client|Scale client|organizationId|customer@example/u,
    );
  });

  it("pagina el directorio sintético sin exponer un cursor interno", () => {
    const first = sandbox(
      "https://api.test/v1/clients?pageSize=1",
    ) as { items: unknown[]; nextCursor: string };
    const second = sandbox(
      `https://api.test/v1/clients?pageSize=1&cursor=${first.nextCursor}`,
    ) as { items: unknown[] };

    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toContain("nameKey");
    expect(second.items).toHaveLength(1);
    expect(second.items).not.toEqual(first.items);
  });

  it("rechaza una moneda o reloj inválido", () => {
    const call = parseReadApiRequest(
      new URL("https://api.test/v1/portfolio"),
    );
    expect(() =>
      createSandboxReadApiData(call, "BTC", now),
    ).toThrow(TypeError);
    expect(() =>
      createSandboxReadApiData(call, "PEN", new Date("invalid")),
    ).toThrow(TypeError);
  });
});
