import { describe, expect, it, vi } from "vitest";
import {
  dataRegionForCountry,
  parseProvisioningBody,
  parseProvisioningRequest,
  parseRegionalProjectDirectory,
  routeOrganizationProvisioning,
  type OrganizationProvisioningRequest,
} from "./regional-provisioning-router";

const southKey = `south-${"s".repeat(40)}`;
const northKey = `north-${"n".repeat(40)}`;
const directorySource = {
  "south-america-west": {
    url: "https://south.supabase.example",
    serviceRoleKey: southKey,
  },
  "north-america": {
    url: "https://north.supabase.example/",
    serviceRoleKey: northKey,
  },
};
const request: OrganizationProvisioningRequest = {
  idempotencyKey: "provision-pe-0001",
  name: "Distribuidora Regional",
  countryCode: "PE",
  taxId: "20111111111",
  ownerUserId: "77000000-0000-4000-8000-000000000001",
  ownerFullName: "Propietaria Inicial",
};

describe("router regional de provisioning", () => {
  it("deriva las cinco rutas exclusivamente desde el país", () => {
    expect(dataRegionForCountry("PE")).toBe("south-america-west");
    expect(dataRegionForCountry("CO")).toBe("south-america-west");
    expect(dataRegionForCountry("EC")).toBe("south-america-west");
    expect(dataRegionForCountry("CL")).toBe("south-america-west");
    expect(dataRegionForCountry("MX")).toBe("north-america");
  });

  it("acepta solo el contrato exacto y prohíbe selectores regionales", () => {
    expect(parseProvisioningRequest({ ...request })).toEqual(request);
    expect(() =>
      parseProvisioningRequest({
        ...request,
        dataRegion: "north-america",
      }),
    ).toThrow("campos faltantes o no permitidos");
    expect(() =>
      parseProvisioningRequest({ ...request, currency: "USD" }),
    ).toThrow("campos faltantes o no permitidos");
    expect(() => parseProvisioningBody("x".repeat(8 * 1024 + 1))).toThrow(
      "8 KiB",
    );
  });

  it("exige un directorio exacto, HTTPS y sin secretos en URLs", () => {
    const directory = parseRegionalProjectDirectory(
      JSON.stringify(directorySource),
    );
    expect(directory["north-america"].url).toBe(
      "https://north.supabase.example",
    );
    expect(() =>
      parseRegionalProjectDirectory(JSON.stringify({
        ...directorySource,
        "north-america": {
          ...directorySource["north-america"],
          url: "http://north.internal",
        },
      })),
    ).toThrow("HTTPS");
    expect(() =>
      parseRegionalProjectDirectory(JSON.stringify({
        ...directorySource,
        unexpected: directorySource["south-america-west"],
      })),
    ).toThrow("exactamente ambas regiones");
  });

  it("reenvía al RPC sur sin permitir región, moneda o zona horaria", async () => {
    const fetcher = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body).toEqual({
        requested_idempotency_key: request.idempotencyKey,
        requested_name: request.name,
        requested_country_code: "PE",
        requested_tax_id: request.taxId,
        requested_owner_user_id: request.ownerUserId,
        requested_owner_full_name: request.ownerFullName,
      });
      expect(body).not.toHaveProperty("requested_data_region");
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${southKey}`,
      );
      return Response.json({
        organizationId: "88000000-0000-4000-8000-000000000001",
        countryCode: "PE",
        currency: "PEN",
        timezone: "America/Lima",
        dataRegion: "south-america-west",
        duplicate: false,
        provisionedAt: "2031-01-01T00:00:00.000Z",
      });
    });
    const result = await routeOrganizationProvisioning(
      request,
      parseRegionalProjectDirectory(JSON.stringify(directorySource)),
      fetcher,
    );
    expect(fetcher).toHaveBeenCalledWith(
      "https://south.supabase.example/rest/v1/rpc/provision_organization",
      expect.objectContaining({ method: "POST", redirect: "error" }),
    );
    expect(result).toMatchObject({
      countryCode: "PE",
      dataRegion: "south-america-west",
      duplicate: false,
    });
  });

  it("enruta México al proyecto norte y detecta una respuesta cruzada", async () => {
    const input = { ...request, countryCode: "MX" as const };
    const directory = parseRegionalProjectDirectory(
      JSON.stringify(directorySource),
    );
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toContain("north.supabase.example");
      return Response.json({
        organizationId: "88000000-0000-4000-8000-000000000002",
        countryCode: "MX",
        dataRegion: "south-america-west",
        duplicate: false,
        provisionedAt: "2031-01-01T00:00:00.000Z",
      });
    });
    await expect(
      routeOrganizationProvisioning(input, directory, fetcher),
    ).rejects.toMatchObject({
      code: "regional_response_invalid",
      httpStatus: 502,
    });

    const wrongCurrency = vi.fn(async () =>
      Response.json({
        organizationId: "88000000-0000-4000-8000-000000000002",
        countryCode: "MX",
        currency: "USD",
        timezone: "America/Mexico_City",
        dataRegion: "north-america",
        duplicate: false,
        provisionedAt: "2031-01-01T00:00:00.000Z",
      })
    );
    await expect(
      routeOrganizationProvisioning(input, directory, wrongCurrency),
    ).rejects.toMatchObject({ code: "regional_response_invalid" });
  });

  it("acota respuestas y nunca propaga el body o la credencial regional", async () => {
    const directory = parseRegionalProjectDirectory(
      JSON.stringify(directorySource),
    );
    const rejected = vi.fn(async () =>
      new Response(`sensitive-${southKey}`, { status: 409 })
    );
    await expect(
      routeOrganizationProvisioning(request, directory, rejected),
    ).rejects.toMatchObject({
      code: "regional_provisioning_rejected",
      message: "El proyecto regional rechazó el aprovisionamiento.",
    });

    const oversized = vi.fn(async () =>
      new Response("x".repeat(64 * 1024 + 1), { status: 200 })
    );
    await expect(
      routeOrganizationProvisioning(request, directory, oversized),
    ).rejects.toMatchObject({ code: "regional_response_invalid" });

    const unavailable = vi.fn(async () => {
      throw new Error(`network ${northKey}`);
    });
    await expect(
      routeOrganizationProvisioning(request, directory, unavailable),
    ).rejects.toMatchObject({
      code: "regional_project_unavailable",
      message: "El proyecto regional no está disponible.",
    });
  });
});
