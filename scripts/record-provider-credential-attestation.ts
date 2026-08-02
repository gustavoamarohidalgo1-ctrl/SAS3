import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  providerCredentialEvidenceVariables,
  verifyPreparedProviderCredentialAttestation,
  type PreparedProviderCredentialAttestation,
  type ProviderCredentialContract,
} from "./provider-credential-attestation";

const input = process.argv[2];
const databaseUrl = process.env.DATABASE_URL;
if (!input || !databaseUrl) {
  throw new Error(
    "Uso: DATABASE_URL=... tsx scripts/record-provider-credential-attestation.ts <atestación.json>",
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
if (
  attestation.records.some((record) => record.environment === "production") &&
  process.env.PROVIDER_CREDENTIAL_ATTESTATION_ALLOW_PRODUCTION !== "true"
) {
  throw new Error(
    "La escritura productiva requiere PROVIDER_CREDENTIAL_ATTESTATION_ALLOW_PRODUCTION=true.",
  );
}

for (const record of attestation.records) {
  const variables = providerCredentialEvidenceVariables(record);
  const args = [
    databaseUrl,
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    ...Object.entries(variables).flatMap(([name, value]) => [
      "-v",
      `${name}=${value}`,
    ]),
    "-f",
    "scripts/sql/record-provider-credential-evidence.sql",
  ];
  const result = spawnSync("psql", args, { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(
      `No se registró la evidencia de ${record.dataRegion}.`,
    );
  }
}
console.log(JSON.stringify({
  status: "recorded",
  attestationDigest: attestation.attestationDigest,
  records: attestation.records.length,
}));
