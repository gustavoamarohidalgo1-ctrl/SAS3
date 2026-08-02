import type { DataRegion } from "../../domain/models";
import { parseDataRegion } from "../../domain/region";
import { buildEnvironment } from "../../config/env";
import { RuntimeConfigurationError } from "./RuntimeConfigurationError";

export function configuredDataRegion(): DataRegion | null {
  const value = buildEnvironment.dataRegion;
  if (!value) return null;
  try {
    return parseDataRegion(value);
  } catch {
    throw new RuntimeConfigurationError(
      "data_region_invalid",
      "VITE_DATA_REGION no contiene una región soportada.",
    );
  }
}
