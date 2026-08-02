import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bearerToken,
  requireSharedSecret,
  requireUserJwt,
  requireWorkerSecret,
  validHmacSha256Signature,
  workerSecretEnvName,
} from "./require-auth";

function environment(values: Record<string, string | undefined>) {
  vi.stubGlobal("Deno", {
    env: { get: (name: string) => values[name] },
  });
}

function requestWithHeaders(headers: Record<string, string>) {
  return new Request("https://functions.example/worker", { headers });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("workerSecretEnvName", () => {
  it("deriva la variable de entorno propia de cada worker", () => {
    expect(workerSecretEnvName("process-messages")).toBe(
      "WORKER_SECRET_PROCESS_MESSAGES",
    );
    expect(workerSecretEnvName("process-portfolio-imports")).toBe(
      "WORKER_SECRET_PROCESS_PORTFOLIO_IMPORTS",
    );
  });
});

describe("requireSharedSecret", () => {
  it("autoriza cuando la cabecera coincide con el secreto configurado", () => {
    environment({ WORKER_SECRET_PROCESS_OUTBOX: "s".repeat(32) });
    const request = requestWithHeaders({ "x-worker-secret": "s".repeat(32) });
    expect(
      requireSharedSecret(request, {
        header: "x-worker-secret",
        envName: "WORKER_SECRET_PROCESS_OUTBOX",
        requestId: "req-1",
      }),
    ).toBeNull();
  });

  it("rechaza con 401 cuando falta el secreto configurado o no coincide", async () => {
    environment({ WORKER_SECRET_PROCESS_OUTBOX: "s".repeat(32) });
    const wrong = requireSharedSecret(
      requestWithHeaders({ "x-worker-secret": "t".repeat(32) }),
      {
        header: "x-worker-secret",
        envName: "WORKER_SECRET_PROCESS_OUTBOX",
        requestId: "req-2",
      },
    );
    expect(wrong?.status).toBe(401);
    expect(await wrong?.json()).toEqual({
      error: "No autorizado.",
      requestId: "req-2",
    });

    environment({});
    const unconfigured = requireSharedSecret(
      requestWithHeaders({ "x-worker-secret": "s".repeat(32) }),
      {
        header: "x-worker-secret",
        envName: "WORKER_SECRET_PROCESS_OUTBOX",
        requestId: "req-3",
      },
    );
    expect(unconfigured?.status).toBe(401);
  });
});

describe("requireWorkerSecret", () => {
  it("lee el secreto propio del worker y no el de otro", () => {
    environment({
      WORKER_SECRET_PROCESS_MESSAGES: "m".repeat(32),
      WORKER_SECRET_PROCESS_OUTBOX: "o".repeat(32),
    });
    const authorized = requireWorkerSecret(
      requestWithHeaders({ "x-worker-secret": "m".repeat(32) }),
      "process-messages",
      "req-4",
    );
    expect(authorized).toBeNull();
    const crossWorker = requireWorkerSecret(
      requestWithHeaders({ "x-worker-secret": "o".repeat(32) }),
      "process-messages",
      "req-5",
    );
    expect(crossWorker?.status).toBe(401);
  });
});

describe("bearerToken", () => {
  it("extrae el token Bearer y rechaza otros esquemas", () => {
    expect(
      bearerToken(requestWithHeaders({ Authorization: "Bearer abc.def" })),
    ).toBe("abc.def");
    expect(
      bearerToken(requestWithHeaders({ Authorization: "Portal abc" })),
    ).toBeNull();
    expect(bearerToken(requestWithHeaders({}))).toBeNull();
  });
});

describe("requireUserJwt", () => {
  it("devuelve el usuario cuando Auth acepta el token", async () => {
    environment({
      SUPABASE_URL: "https://project.supabase.co/",
      SUPABASE_ANON_KEY: "sb_publishable_test",
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "user-1", email: "a@b.c" }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = await requireUserJwt("Bearer token-valido");
    expect(user).toEqual({ id: "user-1", email: "a@b.c" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://project.supabase.co/auth/v1/user",
      {
        headers: {
          Authorization: "Bearer token-valido",
          apikey: "sb_publishable_test",
        },
      },
    );
  });

  it("devuelve null sin Bearer, sin URL o cuando Auth rechaza", async () => {
    environment({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "sb_publishable_test",
    });
    expect(await requireUserJwt(null)).toBeNull();
    expect(await requireUserJwt("Portal token")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 401 })),
    );
    expect(await requireUserJwt("Bearer token-rechazado")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("red caída")),
    );
    expect(await requireUserJwt("Bearer token-valido")).toBeNull();
  });
});

describe("validHmacSha256Signature", () => {
  async function sign(body: string, secret: string) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const digest = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(body),
    );
    return `sha256=${
      [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")
    }`;
  }

  it("acepta la firma correcta y rechaza las demás", async () => {
    const signature = await sign("cuerpo-del-webhook", "secreto-meta");
    expect(
      await validHmacSha256Signature(
        signature,
        "secreto-meta",
        "cuerpo-del-webhook",
      ),
    ).toBe(true);
    expect(
      await validHmacSha256Signature(
        signature,
        "otro-secreto",
        "cuerpo-del-webhook",
      ),
    ).toBe(false);
    expect(
      await validHmacSha256Signature(signature, "secreto-meta", "otro-cuerpo"),
    ).toBe(false);
    expect(
      await validHmacSha256Signature(null, "secreto-meta", "cuerpo"),
    ).toBe(false);
    expect(
      await validHmacSha256Signature(signature, undefined, "cuerpo"),
    ).toBe(false);
  });
});
