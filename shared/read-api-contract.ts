import {
  apiLifecycleHeaders,
  type ApiLifecycle,
} from "./api-lifecycle";

export const READ_API_VERSION = "2026-07-27";

export type ReadApiLifecycle = ApiLifecycle;

export const READ_API_LIFECYCLE = {
  majorVersion: 1,
  contractRevision: READ_API_VERSION,
  status: "active",
  introducedAt: "2026-07-27T00:00:00Z",
  deprecationAt: null,
  sunsetAt: null,
  deprecationDocumentationUrl: null,
  minimumNoticeDays: 365,
} as const satisfies ReadApiLifecycle;

export function readApiLifecycleHeaders(
  lifecycle: ReadApiLifecycle = READ_API_LIFECYCLE,
): Record<string, string> {
  return apiLifecycleHeaders(lifecycle);
}

export type ReadApiResource =
  | "portfolio"
  | "client-risks"
  | "invoices"
  | "clients";

export interface ReadApiCall {
  resource: ReadApiResource;
  rpc:
    | "portfolio_summary"
    | "client_risk_summary"
    | "search_invoice_page"
    | "search_client_page";
  args?: Record<string, string | number | null>;
}

export class ReadApiInputError extends Error {}

function pageSize(parameters: URLSearchParams, fallback: number) {
  const raw = parameters.get("pageSize");
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new ReadApiInputError("pageSize debe ser un entero.");
  }
  const parsed = Number(raw);
  if (parsed < 1 || parsed > 100) {
    throw new ReadApiInputError("pageSize debe estar entre 1 y 100.");
  }
  return parsed;
}

function search(parameters: URLSearchParams) {
  const value = parameters.get("search") ?? "";
  if (value.length > 200) {
    throw new ReadApiInputError(
      "La búsqueda no puede superar 200 caracteres.",
    );
  }
  return value;
}

function assertParameters(
  parameters: URLSearchParams,
  allowed: readonly string[],
) {
  for (const key of parameters.keys()) {
    if (!allowed.includes(key)) {
      throw new ReadApiInputError(`El parámetro ${key} no está permitido.`);
    }
  }
}

function encodeBase64Url(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function decodeBase64Url(value: string) {
  if (!/^[A-Za-z0-9_-]+$/u.test(value) || value.length > 1000) {
    throw new ReadApiInputError("El cursor no es válido.");
  }
  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(
    Math.ceil(value.length / 4) * 4,
    "=",
  );
  try {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0),
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ReadApiInputError("El cursor no es válido.");
  }
}

type InvoiceCursor = { kind: "invoice"; dueAt: string; id: string };
type ClientCursor = { kind: "client"; nameKey: string; id: string };

export function encodeReadApiCursor(cursor: InvoiceCursor | ClientCursor) {
  return encodeBase64Url(JSON.stringify(cursor));
}

function decodeReadApiCursor(
  value: string | null,
  kind: "invoice" | "client",
): InvoiceCursor | ClientCursor | null {
  if (value === null) return null;
  try {
    const cursor = JSON.parse(decodeBase64Url(value)) as Record<
      string,
      unknown
    >;
    if (
      cursor.kind !== kind ||
      typeof cursor.id !== "string" ||
      cursor.id.length === 0
    ) {
      throw new Error("shape");
    }
    if (
      kind === "invoice" &&
      (typeof cursor.dueAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/u.test(cursor.dueAt))
    ) {
      throw new Error("invoice shape");
    }
    if (
      kind === "client" &&
      (typeof cursor.nameKey !== "string" || cursor.nameKey.length > 500)
    ) {
      throw new Error("client shape");
    }
    return cursor as unknown as InvoiceCursor | ClientCursor;
  } catch (error) {
    if (error instanceof ReadApiInputError) throw error;
    throw new ReadApiInputError("El cursor no es válido.");
  }
}

export function parseReadApiRequest(url: URL): ReadApiCall {
  const resource = url.pathname.split("/").filter(Boolean).at(-1);
  if (resource === "portfolio") {
    assertParameters(url.searchParams, []);
    return { resource, rpc: "portfolio_summary" };
  }
  if (resource === "client-risks") {
    assertParameters(url.searchParams, []);
    return { resource, rpc: "client_risk_summary" };
  }
  if (resource === "invoices") {
    assertParameters(url.searchParams, [
      "search",
      "status",
      "pageSize",
      "cursor",
    ]);
    const status = url.searchParams.get("status") ?? "all";
    if (!["all", "pending", "promised", "paid", "overdue"].includes(status)) {
      throw new ReadApiInputError("El estado solicitado no es válido.");
    }
    const cursor = decodeReadApiCursor(
      url.searchParams.get("cursor"),
      "invoice",
    ) as InvoiceCursor | null;
    return {
      resource,
      rpc: "search_invoice_page",
      args: {
        search_text: search(url.searchParams),
        status_filter: status,
        cursor_due_at: cursor?.dueAt ?? null,
        cursor_id: cursor?.id ?? null,
        page_size: pageSize(url.searchParams, 50),
      },
    };
  }
  if (resource === "clients") {
    assertParameters(url.searchParams, ["search", "pageSize", "cursor"]);
    const cursor = decodeReadApiCursor(
      url.searchParams.get("cursor"),
      "client",
    ) as ClientCursor | null;
    return {
      resource,
      rpc: "search_client_page",
      args: {
        search_text: search(url.searchParams),
        cursor_name_key: cursor?.nameKey ?? null,
        cursor_id: cursor?.id ?? null,
        page_size: pageSize(url.searchParams, 24),
      },
    };
  }
  throw new ReadApiInputError("El recurso de lectura no existe.");
}

export function toPublicReadApiData(
  resource: ReadApiResource,
  value: unknown,
) {
  if (
    (resource !== "invoices" && resource !== "clients") ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return value;
  }
  const data = value as Record<string, unknown>;
  const cursor =
    data.nextCursor && typeof data.nextCursor === "object"
      ? (data.nextCursor as Record<string, unknown>)
      : null;
  if (!cursor) return { ...data, nextCursor: null };
  const nextCursor =
    resource === "invoices"
      ? encodeReadApiCursor({
          kind: "invoice",
          dueAt: String(cursor.dueAt),
          id: String(cursor.id),
        })
      : encodeReadApiCursor({
          kind: "client",
          nameKey: String(cursor.nameKey),
          id: String(cursor.id),
        });
  return { ...data, nextCursor };
}
