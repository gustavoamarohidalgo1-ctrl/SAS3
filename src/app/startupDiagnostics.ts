export type StartupFailureCode =
  | "backend_configuration_missing"
  | "release_id_invalid"
  | "data_region_missing"
  | "data_region_invalid"
  | "application_initialization_failed";

const knownCodes = new Set<StartupFailureCode>([
  "backend_configuration_missing",
  "release_id_invalid",
  "data_region_missing",
  "data_region_invalid",
  "application_initialization_failed",
]);

export interface StartupDiagnostic {
  event: "application.startup_failed";
  code: StartupFailureCode;
  releaseId: string;
  applicationMode: "demo" | "production";
  dataRegion: string;
}

function failureCode(cause: unknown): StartupFailureCode {
  if (!cause || typeof cause !== "object" || !("code" in cause)) {
    return "application_initialization_failed";
  }
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" &&
      knownCodes.has(code as StartupFailureCode)
    ? code as StartupFailureCode
    : "application_initialization_failed";
}

export function reportStartupFailure(
  cause: unknown,
  context: Omit<StartupDiagnostic, "event" | "code">,
  reporter: Pick<Console, "error"> = console,
): StartupDiagnostic {
  const diagnostic: StartupDiagnostic = {
    event: "application.startup_failed",
    code: failureCode(cause),
    releaseId: context.releaseId,
    applicationMode: context.applicationMode,
    dataRegion: context.dataRegion,
  };
  reporter.error(JSON.stringify(diagnostic));
  return diagnostic;
}
