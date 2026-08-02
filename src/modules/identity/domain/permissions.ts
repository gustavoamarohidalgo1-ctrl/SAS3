import type { CurrentUser, MemberRole } from "../../../domain/models";

export type Permission =
  | "invoice:create"
  | "invoice:cancel"
  | "payment:register"
  | "promise:register"
  | "credit:evaluate"
  | "portfolio:import"
  | "tax-document:review"
  | "bank-movement:review"
  | "operations:manage"
  | "automation:manage"
  | "client:manage"
  | "team:manage"
  | "message:send"
  | "integration:manage"
  | "workspace:reset";

const grants: Record<MemberRole, Permission[]> = {
  owner: [
    "invoice:create",
    "invoice:cancel",
    "payment:register",
    "promise:register",
    "credit:evaluate",
    "portfolio:import",
    "tax-document:review",
    "bank-movement:review",
    "operations:manage",
    "automation:manage",
    "client:manage",
    "team:manage",
    "message:send",
    "integration:manage",
    "workspace:reset",
  ],
  admin: [
    "invoice:create",
    "invoice:cancel",
    "payment:register",
    "promise:register",
    "credit:evaluate",
    "portfolio:import",
    "tax-document:review",
    "bank-movement:review",
    "operations:manage",
    "automation:manage",
    "client:manage",
    "team:manage",
    "message:send",
    "integration:manage",
  ],
  collector: [
    "invoice:create",
    "payment:register",
    "promise:register",
    "credit:evaluate",
    "portfolio:import",
    "tax-document:review",
    "bank-movement:review",
    "operations:manage",
    "message:send",
  ],
  sales: ["promise:register", "credit:evaluate"],
};

export function can(role: MemberRole, permission: Permission) {
  return grants[role].includes(permission);
}

export function assertPermission(role: MemberRole, permission: Permission) {
  if (!can(role, permission)) {
    throw new Error(`El rol ${role} no tiene el permiso ${permission}.`);
  }
}

export function authorize(
  user: CurrentUser | null,
  permission: Permission,
): CurrentUser {
  if (!user) throw new Error("Debes iniciar sesión para realizar esta operación.");
  assertPermission(user.role, permission);
  return user;
}
