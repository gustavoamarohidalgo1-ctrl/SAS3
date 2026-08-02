import { describe, expect, it } from "vitest";
import source from "../config/provider-credential-contract.json";
import {
  buildProviderCredentialContract,
  prepareProviderCredentialAttestation,
  providerCredentialEvidenceVariables,
  providerCredentialSha256,
  verifyPreparedProviderCredentialAttestation,
  type ProviderCredentialContractSource,
  type ProviderCredentialObservation,
} from "./provider-credential-attestation";

const contract = buildProviderCredentialContract(
  source as ProviderCredentialContractSource,
);
const release = {
  releaseId: "release-2031.1",
  manifestSha256: "a".repeat(64),
};
const now = new Date("2031-01-02T00:00:00.000Z");
const controls = {
  brokerRegionScoped: true,
  workloadIdentityVerified: true,
  crossOrganizationDenied: true,
  crossRegionDenied: true,
  previousVersionRevoked: true,
  auditRedactionVerified: true,
};

function region(dataRegion: string, prefix: string) {
  return {
    dataRegion,
    brokerProvider: "secret-broker-v1",
    keyStoreProvider: "regional-kms-v1",
    workloadIdentityProvider: "oidc-workload-v1",
    controls: { ...controls },
    rotations: [
      {
        integrationKind: "bank" as const,
        previousVersionSha256: prefix.repeat(64),
        activeVersionSha256: "b".repeat(64),
        rotatedAt: "2031-01-01T22:00:00.000Z",
        activeExpiresAt: "2031-01-02T01:00:00.000Z",
      },
      {
        integrationKind: "tax" as const,
        previousVersionSha256: prefix.repeat(64),
        activeVersionSha256: "c".repeat(64),
        rotatedAt: "2031-01-01T22:05:00.000Z",
        activeExpiresAt: "2031-01-02T01:05:00.000Z",
      },
    ],
    evidenceUrl: `https://evidence.example/${dataRegion}`,
    observedAt: "2031-01-01T23:30:00.000Z",
  };
}

function observation(): ProviderCredentialObservation {
  return {
    schemaVersion: 1,
    source: "provider-secret-pipeline-v1",
    environment: "production",
    attestationId: "credential-rotation-2031.1",
    contractDigest: contract.contractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
    regions: [
      region("south-america-west", "d"),
      region("north-america", "e"),
    ],
  };
}

describe("provider credential attestation", () => {
  it("prepara evidencia de banco y tributación en ambas regiones", () => {
    const prepared = prepareProviderCredentialAttestation(
      contract,
      release,
      observation(),
      now,
    );
    expect(prepared.records).toHaveLength(2);
    expect(prepared.records.flatMap(({ rotations }) => rotations)).toHaveLength(
      4,
    );
    expect(() =>
      verifyPreparedProviderCredentialAttestation(
        prepared,
        contract,
        release,
        now,
      )
    ).not.toThrow();
    const variables = providerCredentialEvidenceVariables(prepared.records[0]);
    expect(Object.keys(variables)).toHaveLength(24);
    expect(variables.requested_bank_active_version_sha256).toBe(
      "b".repeat(64),
    );
    expect(
      Object.keys(variables).some(
        (key) => /token|secret_value|credential_value|request_body/iu.test(key),
      ),
    ).toBe(false);
  });

  it("rechaza región o capacidad faltante", () => {
    const missingRegion = observation();
    missingRegion.regions.pop();
    expect(() =>
      prepareProviderCredentialAttestation(
        contract,
        release,
        missingRegion,
        now,
      )
    ).toThrow("faltan regiones");

    const missingKind = observation();
    missingKind.regions[0].rotations.pop();
    expect(() =>
      prepareProviderCredentialAttestation(
        contract,
        release,
        missingKind,
        now,
      )
    ).toThrow("ambas rotaciones");
  });

  it("falla si aislamiento, revocación o redacción no están demostrados", () => {
    for (const control of [
      "crossOrganizationDenied",
      "crossRegionDenied",
      "previousVersionRevoked",
      "auditRedactionVerified",
    ]) {
      const input = observation();
      input.regions[0].controls[control] = false;
      expect(() =>
        prepareProviderCredentialAttestation(contract, release, input, now)
      ).toThrow(control);
    }
  });

  it("rechaza una versión sin cambio, rotación antigua o secreto vencido", () => {
    const unchanged = observation();
    unchanged.regions[0].rotations[0].activeVersionSha256 =
      unchanged.regions[0].rotations[0].previousVersionSha256;
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, unchanged, now)
    ).toThrow("cambio de versión");

    const stale = observation();
    stale.regions[0].rotations[0].rotatedAt =
      "2030-01-01T00:00:00.000Z";
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, stale, now)
    ).toThrow("rotación vencida");

    const expired = observation();
    expired.regions[0].rotations[0].activeExpiresAt =
      "2031-01-01T23:30:10.000Z";
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, expired, now)
    ).toThrow("rotación vencida");
  });

  it("rechaza campos sensibles y URLs con query", () => {
    const sensitive = observation() as ProviderCredentialObservation & {
      brokerToken: string;
    };
    sensitive.brokerToken = "forbidden";
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, sensitive, now)
    ).toThrow("campo sensible");

    const disguised = observation() as ProviderCredentialObservation & {
      value: string;
    };
    disguised.value = "disguised-secret";
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, disguised, now)
    ).toThrow("campos extra");

    const query = observation();
    query.regions[0].evidenceUrl =
      "https://evidence.example/south?access_token=forbidden";
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, query, now)
    ).toThrow("evidenceUrl");
  });

  it("rechaza evidencia productiva sintética o desactualizada", () => {
    const synthetic = observation();
    synthetic.regions[0].evidenceUrl = "ci://secret-test/south";
    expect(() =>
      prepareProviderCredentialAttestation(
        contract,
        release,
        synthetic,
        now,
      )
    ).toThrow("evidenceUrl");

    const stale = observation();
    stale.regions[0].observedAt = "2030-12-30T00:00:00.000Z";
    expect(() =>
      prepareProviderCredentialAttestation(contract, release, stale, now)
    ).toThrow("evidencia vencida");
  });

  it("detecta alteración aun si se recalcula el digest", () => {
    const prepared = prepareProviderCredentialAttestation(
      contract,
      release,
      observation(),
      now,
    );
    prepared.records[1].measurementSource = "other-pipeline-v1";
    const { attestationDigest: _discarded, ...unsigned } = prepared;
    void _discarded;
    prepared.attestationDigest = providerCredentialSha256(unsigned);
    expect(() =>
      verifyPreparedProviderCredentialAttestation(
        prepared,
        contract,
        release,
        now,
      )
    ).toThrow("no comparten identidad");
  });
});
