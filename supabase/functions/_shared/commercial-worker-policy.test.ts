import { describe, expect, it } from "vitest";
import {
  isRetryableProviderStatus,
  normalizeProviderTemplateStatus,
  templateRetryDelayMs,
} from "./commercial-worker-policy";

describe("commercial worker policy", () => {
  it("separa rechazo funcional de indisponibilidad técnica", () => {
    expect(isRetryableProviderStatus(400)).toBe(false);
    expect(isRetryableProviderStatus(422)).toBe(false);
    expect(isRetryableProviderStatus(408)).toBe(true);
    expect(isRetryableProviderStatus(429)).toBe(true);
    expect(isRetryableProviderStatus(503)).toBe(true);
  });

  it("normaliza únicamente estados terminales conocidos", () => {
    expect(normalizeProviderTemplateStatus("APPROVED")).toBe("approved");
    expect(normalizeProviderTemplateStatus("rejected"))
      .toBe("provider_rejected");
    expect(normalizeProviderTemplateStatus("in_review"))
      .toBe("pending_provider");
  });

  it("limita el backoff exponencial a quince minutos", () => {
    expect(templateRetryDelayMs(1)).toBe(60_000);
    expect(templateRetryDelayMs(20)).toBe(900_000);
  });
});
