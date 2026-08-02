import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildInfrastructureContract,
  type InfrastructureContract,
  type InfrastructureContractSource,
} from "./infrastructure-attestation";

const root = process.cwd();
const source = JSON.parse(
  readFileSync(join(root, "config/infrastructure-contract.json"), "utf8"),
) as InfrastructureContractSource;
const expected = buildInfrastructureContract(source);
const generated = JSON.parse(
  readFileSync(join(root, "dist/infrastructure-contract.json"), "utf8"),
) as InfrastructureContract;
if (JSON.stringify(generated) !== JSON.stringify(expected)) {
  throw new Error(
    "Infrastructure contract gate: el artefacto no coincide con su fuente.",
  );
}
console.log(
  JSON.stringify({
    status: "passed",
    contractId: generated.contractId,
    contractDigest: generated.contractDigest,
    regions: generated.requiredRegions.length,
    countries: generated.requiredRegions.flatMap((region) => region.countries)
      .length,
    minimumApiZones: generated.minimumApiZones,
    minimumDatabaseZones: generated.minimumDatabaseZones,
  }),
);
