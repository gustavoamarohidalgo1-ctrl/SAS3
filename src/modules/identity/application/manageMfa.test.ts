import { describe, expect, it, vi } from "vitest";
import type { IdentityGateway } from "../../../domain/contracts/IdentityGateway";
import {
  beginTotpEnrollment,
  verifyTotp,
} from "./manageMfa";

function gateway(): IdentityGateway {
  return {
    getCurrentIdentity: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    onAuthChange: vi.fn(),
    getMfaStatus: vi.fn(),
    beginTotpEnrollment: vi.fn().mockResolvedValue({
      factorId: "factor-1",
      qrCode: "<svg/>",
      secret: "SECRET",
    }),
    verifyTotp: vi.fn().mockResolvedValue({
      currentLevel: "aal2",
      nextLevel: "aal2",
      verifiedTotpFactors: [],
    }),
  };
}

describe("administración MFA", () => {
  it("normaliza el nombre antes de iniciar el enrolamiento", async () => {
    const identity = gateway();
    await beginTotpEnrollment(identity, "  CobraClaro  ");
    expect(identity.beginTotpEnrollment).toHaveBeenCalledWith("CobraClaro");
  });

  it("rechaza nombres y códigos inválidos antes del adaptador", async () => {
    const identity = gateway();
    expect(() => beginTotpEnrollment(identity, "x")).toThrow(
      "entre 3 y 50",
    );
    expect(() => verifyTotp(identity, "factor-1", "123")).toThrow(
      "seis dígitos",
    );
    expect(identity.beginTotpEnrollment).not.toHaveBeenCalled();
    expect(identity.verifyTotp).not.toHaveBeenCalled();
  });
});
