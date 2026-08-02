import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  parseProvisioningBody,
  parseRegionalProjectDirectory,
  RegionalProvisioningError,
  routeOrganizationProvisioning,
} from "../_shared/regional-provisioning-router.ts";
import { logEvent } from "../_shared/observability.ts";
import { requireSharedSecret } from "../_shared/require-auth.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  if (request.method !== "POST") {
    return Response.json(
      { error: "Método no permitido.", requestId },
      { status: 405, headers: { allow: "POST" } },
    );
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json(
      { error: "Content-Type debe ser application/json.", requestId },
      { status: 415 },
    );
  }
  const unauthorized = requireSharedSecret(request, {
    header: "x-provisioning-secret",
    envName: "PROVISIONING_SHARED_SECRET",
    requestId,
  });
  if (unauthorized) return unauthorized;
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > 8 * 1024) {
    return Response.json(
      { error: "Solicitud demasiado grande.", requestId },
      { status: 413 },
    );
  }

  try {
    const input = parseProvisioningBody(await request.text());
    const directory = parseRegionalProjectDirectory(
      Deno.env.get("PROVISIONING_REGIONAL_PROJECTS"),
    );
    const result = await routeOrganizationProvisioning(input, directory);
    logEvent("info", "organization.provisioned", {
      requestId,
      countryCode: result.countryCode,
      dataRegion: result.dataRegion,
      duplicate: result.duplicate,
    });
    return Response.json({ data: result, requestId }, { status: 200 });
  } catch (error) {
    const failure = error instanceof RegionalProvisioningError
      ? error
      : new RegionalProvisioningError(
        "provisioning_failed",
        500,
        "No se pudo aprovisionar la organización.",
      );
    logEvent("error", "organization.provisioning_failed", {
      requestId,
      code: failure.code,
    });
    return Response.json(
      { error: failure.message, code: failure.code, requestId },
      { status: failure.httpStatus },
    );
  }
});
