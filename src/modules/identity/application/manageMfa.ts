import type {
  IdentityGateway,
  MfaStatus,
  TotpEnrollment,
} from "../../../domain/contracts/IdentityGateway";

export function loadMfaStatus(
  gateway: IdentityGateway,
): Promise<MfaStatus> {
  return gateway.getMfaStatus();
}

export function beginTotpEnrollment(
  gateway: IdentityGateway,
  friendlyName: string,
): Promise<TotpEnrollment> {
  const normalizedName = friendlyName.trim();
  if (normalizedName.length < 3 || normalizedName.length > 50) {
    throw new Error(
      "El nombre del autenticador debe tener entre 3 y 50 caracteres.",
    );
  }
  return gateway.beginTotpEnrollment(normalizedName);
}

export function verifyTotp(
  gateway: IdentityGateway,
  factorId: string,
  code: string,
): Promise<MfaStatus> {
  if (!factorId) throw new Error("Selecciona un autenticador válido.");
  if (!/^\d{6}$/u.test(code)) {
    throw new Error("Ingresa el código de seis dígitos.");
  }
  return gateway.verifyTotp(factorId, code);
}
