import type { AuthIdentity } from "../../../domain/contracts/IdentityGateway";
import type {
  OrganizationContext,
  OrganizationGateway,
} from "../../../domain/contracts/OrganizationGateway";

export async function loadOrganizationContext(
  gateway: OrganizationGateway,
  identity: AuthIdentity,
): Promise<OrganizationContext> {
  const context = await gateway.current(identity);
  if (context.user.id !== identity.id || context.user.email !== identity.email) {
    throw new Error("El contexto organizacional no corresponde a la sesión.");
  }
  if (!context.user.organizationName.trim()) {
    throw new Error("La organización no tiene un nombre válido.");
  }
  if (!Number.isInteger(context.memberCount) || context.memberCount < 1) {
    throw new Error("El número de miembros de la organización es inválido.");
  }
  return context;
}
