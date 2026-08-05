import { describe, expect, it } from "vitest";
import { evaluateLegalReadiness, legalControlIds } from "./legal-readiness";

const approved = {
  status: "approved",
  reviewedAt: "2026-07-01T00:00:00Z",
  expiresAt: "2027-07-01T00:00:00Z",
  reviewer: "Asesoría legal PE",
  evidenceUri: "evidence://legal/control-1",
};

const manifest = {
  schemaVersion: 1,
  jurisdiction: "PE",
  controls: Object.fromEntries(legalControlIds.map((id) => [id, approved])),
};

describe("legal readiness", () => {
  it("acepta controles vigentes para el alcance mínimo", () => {
    expect(evaluateLegalReadiness(
      manifest,
      { VITE_PILOT_CAPABILITIES: "dashboard,portfolio" },
      new Date("2026-08-02T00:00:00Z"),
    )).toMatchObject({
      status: "passed",
      requiredControls: ["dataProtection", "consumerCollections"],
    });
  });

  it("exige consentimiento para mensajería y transferencia cuando aplica", () => {
    const report = evaluateLegalReadiness(
      { ...manifest, controls: {
        ...manifest.controls,
        whatsappConsent: { status: "pending" },
        crossBorderTransfer: { status: "pending" },
      } },
      {
        VITE_PILOT_CAPABILITIES: "dashboard,messages",
        PILOT_CROSS_BORDER_DATA: "true",
      },
      new Date("2026-08-02T00:00:00Z"),
    );
    expect(report.status).toBe("failed");
    expect(report.issues.map((issue) => issue.control)).toEqual([
      "whatsappConsent",
      "crossBorderTransfer",
    ]);
  });

  it("rechaza evidencia incompleta, futura o vencida", () => {
    const report = evaluateLegalReadiness({
      ...manifest,
      controls: {
        ...manifest.controls,
        dataProtection: {
          ...approved,
          reviewedAt: "2026-09-01T00:00:00Z",
          expiresAt: "2026-07-01T00:00:00Z",
          reviewer: "",
          evidenceUri: "file:///tmp/private",
        },
      },
    }, {}, new Date("2026-08-02T00:00:00Z"));
    expect(report.issues.filter((issue) => issue.control === "dataProtection"))
      .toHaveLength(4);
  });
});
