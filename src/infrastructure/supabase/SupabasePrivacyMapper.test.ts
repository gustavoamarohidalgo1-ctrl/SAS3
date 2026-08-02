import { describe, expect, it } from "vitest";
import { mapPrivacyWorkQueue } from "./SupabasePrivacyMapper";

describe("mapPrivacyWorkQueue", () => {
  it("validates and maps the administrative queue", () => {
    expect(mapPrivacyWorkQueue({
      requests: [{
        id: "request-1",
        type: "access",
        status: "open",
        dueAt: "2026-08-10",
        createdAt: "2026-07-29T10:00:00Z",
        clientId: "client-1",
        clientName: "Cliente Uno",
      }],
      incidents: [{
        id: "incident-1",
        summary: "Exposición accidental de una exportación",
        status: "investigating",
        detectedAt: "2026-07-29T10:00:00Z",
        notificationDueAt: "2026-07-31T10:00:00Z",
      }],
    })).toMatchObject({
      requests: [{ id: "request-1", type: "access" }],
      incidents: [{ id: "incident-1", status: "investigating" }],
    });
  });

  it("rejects an unknown state instead of trusting an RPC cast", () => {
    expect(() => mapPrivacyWorkQueue({
      requests: [{
        id: "request-1",
        type: "access",
        status: "invented",
      }],
      incidents: [],
    })).toThrow("estado válido");
  });
});
