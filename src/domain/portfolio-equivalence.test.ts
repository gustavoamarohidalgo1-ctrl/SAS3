import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { collectionMetrics, daysFromDue, riskForClient } from "./portfolio";
import { fromMinorUnits, toMinorUnits } from "./money";
import type { Client, Invoice, Payment, RiskLevel } from "./models";

// Test de equivalencia semántica: el fixture compartido
// shared/fixtures/portfolio-equivalence.fixture.json es la fuente de verdad
// (agregados calculados a mano, en unidades menores). El espejo en base de
// datos es supabase/tests/portfolio_summary_equivalence.sql: ambos deben
// mantenerse sincronizados con el fixture.

interface Fixture {
  referencia: { today: string; timezone: string; currency: "PEN" };
  clientes: Array<{
    id: string;
    nombre: string;
    taxId: string;
    limiteCreditoMinor: number;
    moneda: "PEN";
  }>;
  facturas: Array<{
    id: string;
    numero: string;
    clienteId: string;
    emitida: string;
    vence: string;
    montoOriginalMinor: number;
    saldoMinor: number;
    moneda: "PEN";
    estado: Invoice["status"];
  }>;
  pagos: Array<{
    id: string;
    facturaId: string;
    montoMinor: number;
    moneda: "PEN";
    pagadoEn: string;
    metodo: Payment["method"];
  }>;
  promesas: Array<{
    id: string;
    facturaId: string;
    montoMinor: number;
    estado: "active" | "kept" | "broken";
  }>;
  agregadosEsperados: {
    portfolioSummary: {
      currency: string;
      openInvoiceCount: number;
      portfolioMinor: number;
      overdueInvoiceCount: number;
      overdueAmountMinor: number;
      recoveredMinor: number;
      recoveredThisMonthMinor: number;
      activePromiseCount: number;
      activePromiseAmountMinor: number;
      averageCollectionDays: number;
    };
    clientRiskSummary: {
      totalClients: number;
      healthyClients: number;
      watchClients: number;
      criticalClients: number;
    };
    riesgoPorCliente: Record<string, RiskLevel>;
  };
}

const fixturePath = fileURLToPath(
  new URL("../../shared/fixtures/portfolio-equivalence.fixture.json", import.meta.url),
);
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as Fixture;

const { today, currency } = fixture.referencia;
const esperado = fixture.agregadosEsperados.portfolioSummary;

const clients: Client[] = fixture.clientes.map((cliente) => ({
  id: cliente.id,
  name: cliente.nombre,
  ruc: cliente.taxId,
  contact: cliente.nombre,
  phone: "+51000000000",
  creditLimit: fromMinorUnits(cliente.limiteCreditoMinor, cliente.moneda),
  creditCurrency: cliente.moneda,
  salesperson: "Equivalencia",
  risk: "healthy",
}));

const invoices: Invoice[] = fixture.facturas.map((factura) => ({
  id: factura.id,
  number: factura.numero,
  clientId: factura.clienteId,
  issuedAt: factura.emitida,
  dueAt: factura.vence,
  amount: fromMinorUnits(factura.montoOriginalMinor, factura.moneda),
  outstandingAmount: fromMinorUnits(factura.saldoMinor, factura.moneda),
  currency: factura.moneda,
  status: factura.estado,
}));

const payments: Payment[] = fixture.pagos.map((pago) => ({
  id: pago.id,
  invoiceId: pago.facturaId,
  amount: fromMinorUnits(pago.montoMinor, pago.moneda),
  currency: pago.moneda,
  paidAt: pago.pagadoEn,
  method: pago.metodo,
}));

describe("equivalencia de cartera contra el fixture compartido", () => {
  it("el reloj fijado reproduce los días de atraso del fixture", () => {
    expect(today).toBe("2026-07-15");
    expect(daysFromDue("2026-06-09", today)).toBe(36);
    expect(daysFromDue("2026-07-15", today)).toBe(0);
    expect(daysFromDue("2026-07-30", today)).toBeLessThan(0);
  });

  it("portfolioSummary coincide campo a campo con los agregados esperados", () => {
    // Misma composición que createLocalCobraClaroStore.portfolioSummary.
    const metrics = collectionMetrics(invoices, payments, currency, today);
    const openInvoiceCount = invoices.filter((invoice) =>
      ["pending", "promised"].includes(invoice.status),
    ).length;
    const activePromises = fixture.promesas.filter(
      (promesa) => promesa.estado === "active",
    );
    const recoveredThisMonth = collectionMetrics(
      invoices,
      payments.filter(
        (payment) => payment.paidAt.slice(0, 7) === today.slice(0, 7),
      ),
      currency,
      today,
    ).recovered;

    expect(currency).toBe(esperado.currency);
    expect(openInvoiceCount).toBe(esperado.openInvoiceCount);
    expect(toMinorUnits(metrics.portfolio, currency)).toBe(
      esperado.portfolioMinor,
    );
    expect(metrics.overdue.length).toBe(esperado.overdueInvoiceCount);
    expect(toMinorUnits(metrics.overdueAmount, currency)).toBe(
      esperado.overdueAmountMinor,
    );
    expect(toMinorUnits(metrics.recovered, currency)).toBe(
      esperado.recoveredMinor,
    );
    expect(toMinorUnits(recoveredThisMonth, currency)).toBe(
      esperado.recoveredThisMonthMinor,
    );
    expect(activePromises.length).toBe(esperado.activePromiseCount);
    expect(
      activePromises.reduce((total, promesa) => total + promesa.montoMinor, 0),
    ).toBe(esperado.activePromiseAmountMinor);
    expect(metrics.averageCollectionDays).toBe(
      esperado.averageCollectionDays,
    );
  });

  it("riskForClient clasifica a cada cliente como espera el fixture", () => {
    for (const client of clients) {
      expect(riskForClient(client, invoices, today), client.id).toBe(
        fixture.agregadosEsperados.riesgoPorCliente[client.id],
      );
    }
  });

  it("clientRiskSummary coincide con los conteos esperados", () => {
    const resumen = fixture.agregadosEsperados.clientRiskSummary;
    const porNivel = (nivel: RiskLevel) =>
      clients.filter(
        (client) => riskForClient(client, invoices, today) === nivel,
      ).length;
    expect(clients.length).toBe(resumen.totalClients);
    expect(porNivel("healthy")).toBe(resumen.healthyClients);
    expect(porNivel("watch")).toBe(resumen.watchClients);
    expect(porNivel("critical")).toBe(resumen.criticalClients);
  });
});
