import type { IdentityGateway } from "../../domain/contracts/IdentityGateway";
import {
  beginTotpEnrollment,
  loadMfaStatus,
  verifyTotp,
} from "../../modules/identity/application/manageMfa";
import type { CobraClaroStore } from "../providers/CobraClaroContext";

type IdentityActions = Pick<
  CobraClaroStore,
  "loadMfaStatus" | "beginTotpEnrollment" | "verifyTotp" | "terminateOtherSessions"
>;

export function createIdentityActions(
  gateway: IdentityGateway,
): IdentityActions {
  return {
    loadMfaStatus: () => loadMfaStatus(gateway),
    beginTotpEnrollment: (friendlyName) =>
      beginTotpEnrollment(gateway, friendlyName),
    verifyTotp: (factorId, code) => verifyTotp(gateway, factorId, code),
    terminateOtherSessions: async () => {
      if (!gateway.terminateOtherSessions) {
        throw new Error("El proveedor de identidad no permite cerrar otras sesiones.");
      }
      await gateway.terminateOtherSessions();
    },
  };
}
