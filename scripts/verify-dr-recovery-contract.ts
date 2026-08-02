import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildDrRecoveryContract,
  type DrRecoveryContract,
  type DrRecoveryContractSource,
} from "./dr-attestation";

const source = JSON.parse(
  readFileSync(resolve("config/dr-recovery-contract.json"), "utf8"),
) as DrRecoveryContractSource;
const infrastructure = JSON.parse(
  readFileSync(resolve("dist/infrastructure-contract.json"), "utf8"),
) as { contractDigest: string };
const artifact = JSON.parse(
  readFileSync(resolve("dist/dr-recovery-contract.json"), "utf8"),
) as DrRecoveryContract;
const expected = buildDrRecoveryContract(
  source,
  infrastructure.contractDigest,
);
if (JSON.stringify(artifact) !== JSON.stringify(expected)) {
  throw new Error(
    "dist/dr-recovery-contract.json no corresponde a la fuente y topología actuales.",
  );
}
console.log(
  JSON.stringify({
    status: "passed",
    contractId: artifact.contractId,
    contractDigest: artifact.contractDigest,
    regions: artifact.requiredRegions.length,
    rtoTargetSeconds: artifact.rtoTargetSeconds,
    rpoTargetSeconds: artifact.rpoTargetSeconds,
  }),
);
