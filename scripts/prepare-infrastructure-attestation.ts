import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  prepareInfrastructureAttestation,
  type InfrastructureContract,
  type InfrastructureObservation,
} from "./infrastructure-attestation";

const input = process.argv[2];
const output = process.argv[3];
if (!input || !output) {
  throw new Error(
    "Uso: tsx scripts/prepare-infrastructure-attestation.ts <observación.json> <salida.json>",
  );
}
const contract = JSON.parse(
  readFileSync(resolve("dist/infrastructure-contract.json"), "utf8"),
) as InfrastructureContract;
const manifestSidecar = readFileSync(
  resolve("dist/release-manifest.sha256"),
  "utf8",
).match(/^([0-9a-f]{64}) {2}release-manifest\.json\n?$/u)?.[1];
if (!manifestSidecar) throw new Error("Sidecar de release inválido.");
const release = JSON.parse(
  readFileSync(resolve("dist/release-manifest.json"), "utf8"),
) as { releaseId: string };
const observation = JSON.parse(
  readFileSync(resolve(input), "utf8"),
) as InfrastructureObservation;
const prepared = prepareInfrastructureAttestation(
  contract,
  { releaseId: release.releaseId, manifestSha256: manifestSidecar },
  observation,
);
writeFileSync(resolve(output), `${JSON.stringify(prepared, null, 2)}\n`, {
  flag: "wx",
});
console.log(
  JSON.stringify({
    status: "prepared",
    attestationDigest: prepared.attestationDigest,
    records: prepared.records.length,
    output: resolve(output),
  }),
);
