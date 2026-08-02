import type { CurrentUser } from "../../domain/models";

export const LOCAL_USER_KEY = "cobraclaro-user-v1";

export function readLocalUser(storage: Storage): CurrentUser | null {
  try {
    const raw = storage.getItem(LOCAL_USER_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("id" in parsed) ||
      typeof parsed.id !== "string" ||
      !("email" in parsed) ||
      typeof parsed.email !== "string" ||
      !("name" in parsed) ||
      typeof parsed.name !== "string" ||
      !("role" in parsed) ||
      !["owner", "admin", "collector", "sales"].includes(String(parsed.role)) ||
      !("organizationName" in parsed) ||
      typeof parsed.organizationName !== "string"
    ) {
      return null;
    }
    return parsed as CurrentUser;
  } catch {
    return null;
  }
}
