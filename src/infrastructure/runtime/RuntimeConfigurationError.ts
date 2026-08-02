export type RuntimeConfigurationErrorCode =
  | "backend_configuration_missing"
  | "release_id_invalid"
  | "data_region_missing"
  | "data_region_invalid";

export class RuntimeConfigurationError extends Error {
  constructor(
    readonly code: RuntimeConfigurationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RuntimeConfigurationError";
  }
}
