import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildProviderCredentialContract,
  type ProviderCredentialContract,
  type ProviderCredentialContractSource,
} from "./provider-credential-attestation";

const root = process.cwd();
const source = JSON.parse(
  readFileSync(join(root, "config/provider-credential-contract.json"), "utf8"),
) as ProviderCredentialContractSource;
const expected = buildProviderCredentialContract(source);
const generated = JSON.parse(
  readFileSync(join(root, "dist/provider-credential-contract.json"), "utf8"),
) as ProviderCredentialContract;
if (JSON.stringify(generated) !== JSON.stringify(expected)) {
  throw new Error(
    "Provider credential contract gate: el artefacto no coincide con su fuente.",
  );
}
console.log(JSON.stringify({
  status: "passed",
  contractId: generated.contractId,
  contractDigest: generated.contractDigest,
  regions: generated.requiredRegions.length,
  integrations: generated.requiredIntegrationKinds,
}));
