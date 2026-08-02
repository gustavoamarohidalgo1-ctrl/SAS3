import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildDrRecoveryContract,
  type DrRecoveryContractSource,
} from "./dr-attestation";

const source = JSON.parse(
  readFileSync(resolve("config/dr-recovery-contract.json"), "utf8"),
) as DrRecoveryContractSource;
const infrastructure = JSON.parse(
  readFileSync(resolve("dist/infrastructure-contract.json"), "utf8"),
) as { contractDigest: string };
const contract = buildDrRecoveryContract(
  source,
  infrastructure.contractDigest,
);
writeFileSync(
  resolve("dist/dr-recovery-contract.json"),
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
