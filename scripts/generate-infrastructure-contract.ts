import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildInfrastructureContract,
  type InfrastructureContractSource,
} from "./infrastructure-attestation";

const root = process.cwd();
const source = JSON.parse(
  readFileSync(join(root, "config/infrastructure-contract.json"), "utf8"),
) as InfrastructureContractSource;
const contract = buildInfrastructureContract(source);
writeFileSync(
  join(root, "dist/infrastructure-contract.json"),
  `${JSON.stringify(contract, null, 2)}\n`,
);
console.log(
  JSON.stringify({
    status: "generated",
    contractId: contract.contractId,
    contractDigest: contract.contractDigest,
    regions: contract.requiredRegions.length,
  }),
);
