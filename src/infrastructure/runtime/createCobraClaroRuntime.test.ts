import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { CobraClaroRepository } from "../../domain/contracts/CobraClaroRepository";
import { SupabaseCobraClaroGateway } from "../supabase/SupabaseCobraClaroGateway";
import { SupabaseIdentityGateway } from "../supabase/SupabaseIdentityGateway";
import { SupabaseWorkspaceCommandGateway } from "../supabase/SupabaseWorkspaceCommandGateway";
import { SupabaseApiClientGateway } from "../supabase/SupabaseApiClientGateway";
import { createCobraClaroRuntime } from "./createCobraClaroRuntime";
import { NoopOperationalTelemetryGateway } from "../telemetry/NoopOperationalTelemetryGateway";
import { SupabaseOperationalTelemetryGateway } from "../telemetry/SupabaseOperationalTelemetryGateway";
import { SupabaseSubscriptionGateway } from "../supabase/SupabaseSubscriptionGateway";
import { SupabaseOrganizationGateway } from "../supabase/SupabaseOrganizationGateway";

describe("createCobraClaroRuntime", () => {
  it("usa exclusivamente el repositorio local sin cliente configurado", () => {
    const repository = {
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
    } satisfies CobraClaroRepository;

    const runtime = createCobraClaroRuntime(null, repository);
    expect(runtime.mode).toBe("local");
    if (runtime.mode !== "local") throw new Error("Runtime incorrecto.");
    expect(runtime.repository).toBe(repository);
    expect(runtime.telemetryGateway).toBeInstanceOf(
      NoopOperationalTelemetryGateway,
    );
  });

  it("compone Auth, consultas y comandos cuando existe Supabase", () => {
    const client = {} as SupabaseClient;
    const runtime = createCobraClaroRuntime(
      client,
      undefined,
      "release-test",
      "south-america-west",
    );

    expect(runtime.mode).toBe("supabase");
    if (runtime.mode !== "supabase") throw new Error("Runtime incorrecto.");
    expect(runtime.identityGateway).toBeInstanceOf(SupabaseIdentityGateway);
    expect(runtime.queryGateway).toBeInstanceOf(SupabaseCobraClaroGateway);
    expect(runtime.commandGateway).toBeInstanceOf(
      SupabaseWorkspaceCommandGateway,
    );
    expect(runtime.apiClientGateway).toBeInstanceOf(SupabaseApiClientGateway);
    expect(runtime.subscriptionGateway).toBeInstanceOf(
      SupabaseSubscriptionGateway,
    );
    expect(runtime.organizationGateway).toBeInstanceOf(
      SupabaseOrganizationGateway,
    );
    expect(runtime.telemetryGateway).toBeInstanceOf(
      SupabaseOperationalTelemetryGateway,
    );
  });

  it("falla cerrado si Supabase no declara su región física", () => {
    expect(() =>
      createCobraClaroRuntime(
        {} as SupabaseClient,
        undefined,
        "release-test",
        null,
      ),
    ).toThrow("VITE_DATA_REGION");
  });

  it("falla cerrado cuando producción no tiene backend", () => {
    expect(() =>
      createCobraClaroRuntime(
        null,
        undefined,
        "release-test",
        "south-america-west",
        "production",
      ),
    ).toThrow("runtime de producción");
  });

  it("aísla el demo aunque exista un cliente configurado", () => {
    const repository = {
      load: () => null,
      save: () => undefined,
      clear: () => undefined,
    } satisfies CobraClaroRepository;
    const runtime = createCobraClaroRuntime(
      {} as SupabaseClient,
      repository,
      "development",
      null,
      "demo",
    );
    expect(runtime.mode).toBe("local");
  });
});
