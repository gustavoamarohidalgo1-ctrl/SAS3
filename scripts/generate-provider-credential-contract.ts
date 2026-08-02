import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildProviderCredentialContract,
  type ProviderCredentialContractSource,
} from "./provider-credential-attestation";

const root = process.cwd();
const source = JSON.parse(
  readFileSync(join(root, "config/provider-credential-contract.json"), "utf8"),
) as ProviderCredentialContractSource;
const contract = buildProviderCredentialContract(source);
writeFileSync(
  join(root, "dist/provider-credential-contract.json"),
  `${JSON.stringify(contract, null, 2)}\n`,
);
console.log(JSON.stringify({
  status: "generated",
  contractId: contract.contractId,
  contractDigest: contract.contractDigest,
  regions: contract.requiredRegions.length,
  integrations: contract.requiredIntegrationKinds.length,
}));
