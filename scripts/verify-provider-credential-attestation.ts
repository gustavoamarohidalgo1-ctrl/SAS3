import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  verifyPreparedProviderCredentialAttestation,
  type PreparedProviderCredentialAttestation,
  type ProviderCredentialContract,
} from "./provider-credential-attestation";

const input = process.argv[2];
if (!input) {
  throw new Error(
    "Uso: tsx scripts/verify-provider-credential-attestation.ts <atestación.json>",
  );
}
const attestation = JSON.parse(
  readFileSync(resolve(input), "utf8"),
) as PreparedProviderCredentialAttestation;
const contract = JSON.parse(
  readFileSync(resolve("dist/provider-credential-contract.json"), "utf8"),
) as ProviderCredentialContract;
const release = JSON.parse(
  readFileSync(resolve("dist/release-manifest.json"), "utf8"),
) as { releaseId: string };
const manifestSha256 = readFileSync(
  resolve("dist/release-manifest.sha256"),
  "utf8",
).match(/^([0-9a-f]{64}) {2}release-manifest\.json\n?$/u)?.[1];
if (!manifestSha256) throw new Error("Sidecar de release inválido.");
verifyPreparedProviderCredentialAttestation(
  attestation,
  contract,
  { releaseId: release.releaseId, manifestSha256 },
);
console.log(JSON.stringify({
  status: "passed",
  attestationDigest: attestation.attestationDigest,
  records: attestation.records.length,
}));
