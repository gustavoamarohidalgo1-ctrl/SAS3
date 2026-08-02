import { describe, expect, it } from "vitest";
import { mapClientActivityPageResponse } from "./SupabaseClientActivityMapper";

describe("mapClientActivityPageResponse", () => {
  it("normalizes money and preserves the authoritative cursor", () => {
    expect(
      mapClientActivityPageResponse({
        items: [
          {
            id: "payment-1",
            key: "payment:1",
            kind: "payment",
            occurredAt: "2026-07-29T12:00:00Z",
            title: "Pago de F001",
            detail: "transfer",
            status: "registered",
            amount: 10.129,
            currency: "PEN",
            invoiceId: "invoice-1",
          },
        ],
        hasMore: true,
        nextCursor: {
          occurredAt: "2026-07-29T12:00:00Z",
          key: "payment:1",
        },
      }),
    ).toEqual({
      items: [
        {
          id: "payment-1",
          key: "payment:1",
          kind: "payment",
          occurredAt: "2026-07-29T12:00:00Z",
          title: "Pago de F001",
          detail: "transfer",
          status: "registered",
          amount: 10.13,
          currency: "PEN",
          invoiceId: "invoice-1",
        },
      ],
      hasMore: true,
      nextCursor: {
        occurredAt: "2026-07-29T12:00:00Z",
        key: "payment:1",
      },
    });
  });

  it("rejects unknown event kinds and malformed envelopes", () => {
    expect(() =>
      mapClientActivityPageResponse({
        items: [{ kind: "private_note" }],
      }),
    ).toThrow("tipo de actividad");
    expect(() => mapClientActivityPageResponse({ items: null })).toThrow(
      "formato válido",
    );
  });
});
