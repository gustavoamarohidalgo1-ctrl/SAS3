import { describe, expect, it } from "vitest";
import contractSource from "../config/infrastructure-contract.json";
import {
  buildInfrastructureContract,
  infrastructureEvidenceVariables,
  prepareInfrastructureAttestation,
  sha256,
  verifyPreparedAttestation,
  type InfrastructureContractSource,
  type InfrastructureObservation,
} from "./infrastructure-attestation";

const contract = buildInfrastructureContract(
  contractSource as InfrastructureContractSource,
);
const release = {
  releaseId: "release-2031.1",
  manifestSha256: "a".repeat(64),
};
const now = new Date("2031-01-02T00:00:00.000Z");
const controls = {
  loadBalancerHealthVerified: true,
  databaseHaVerified: true,
  pitrEnabled: true,
  backupsEncrypted: true,
  privateNetworkingEnabled: true,
  secretsRegionScoped: true,
  dataResidencyVerified: true,
};

function observation(): InfrastructureObservation {
  return {
    schemaVersion: 1,
    source: "provider-pipeline-v1",
    environment: "production",
    attestationId: "deploy-2031.1",
    contractDigest: contract.contractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
    regions: [
      {
        dataRegion: "south-america-west",
        computeProvider: "compute-port-v1",
        databaseProvider: "database-port-v1",
        apiZones: ["south-a", "south-b"],
        databaseZones: ["south-a", "south-b"],
        controls: { ...controls },
        evidenceUrl: "https://evidence.example/south",
        observedAt: "2031-01-01T23:30:00.000Z",
      },
      {
        dataRegion: "north-america",
        computeProvider: "compute-port-v1",
        databaseProvider: "database-port-v1",
        apiZones: ["north-a", "north-b"],
        databaseZones: ["north-a", "north-b"],
        controls: { ...controls },
        evidenceUrl: "https://evidence.example/north",
        observedAt: "2031-01-01T23:31:00.000Z",
      },
    ],
  };
}

describe("contrato de atestación de infraestructura", () => {
  it("prepara dos registros ligados al contrato y a la release", () => {
    const prepared = prepareInfrastructureAttestation(
      contract,
      release,
      observation(),
      now,
    );
    expect(prepared.records).toHaveLength(2);
    expect(new Set(
      prepared.records.map((record) => record.topologyDigest),
    ).size).toBe(1);
    expect(prepared.records[0].topologyDigest).not.toBe(
      contract.contractDigest,
    );
    expect(() =>
      verifyPreparedAttestation(prepared, contract, release, now),
    ).not.toThrow();
    expect(
      Object.keys(infrastructureEvidenceVariables(prepared.records[0])),
    ).toHaveLength(18);
  });

  it("rechaza regiones faltantes y zonas duplicadas", () => {
    const missing = observation();
    missing.regions.pop();
    expect(() =>
      prepareInfrastructureAttestation(contract, release, missing, now),
    ).toThrow("faltan regiones");

    const duplicate = observation();
    duplicate.regions[0].apiZones = ["south-a", "south-a"];
    expect(() =>
      prepareInfrastructureAttestation(contract, release, duplicate, now),
    ).toThrow("duplicados");
  });

  it("falla cerrada si un control no está demostrado", () => {
    const input = observation();
    input.regions[0].controls.pitrEnabled = false;
    expect(() =>
      prepareInfrastructureAttestation(contract, release, input, now),
    ).toThrow("pitrEnabled");
  });

  it("rechaza evidencia productiva vencida o sin HTTPS", () => {
    const stale = observation();
    stale.regions[0].observedAt = "2030-12-30T00:00:00.000Z";
    expect(() =>
      prepareInfrastructureAttestation(contract, release, stale, now),
    ).toThrow("vencida");

    const local = observation();
    local.regions[0].evidenceUrl = "ci://synthetic/south";
    expect(() =>
      prepareInfrastructureAttestation(contract, release, local, now),
    ).toThrow("evidenceUrl");
  });

  it("rechaza secretos y una identidad de release diferente", () => {
    const sensitive = observation() as InfrastructureObservation & {
      providerToken: string;
    };
    sensitive.providerToken = "forbidden";
    expect(() =>
      prepareInfrastructureAttestation(contract, release, sensitive, now),
    ).toThrow("campo sensible");

    const wrongRelease = observation();
    wrongRelease.releaseId = "otra-release";
    expect(() =>
      prepareInfrastructureAttestation(contract, release, wrongRelease, now),
    ).toThrow("release desplegada");
  });

  it("detecta alteraciones posteriores en el artefacto preparado", () => {
    const prepared = prepareInfrastructureAttestation(
      contract,
      release,
      observation(),
      now,
    );
    prepared.records[0].apiZoneCount = 99;
    expect(() =>
      verifyPreparedAttestation(prepared, contract, release, now),
    ).toThrow("alterado");

    const recomputed = prepareInfrastructureAttestation(
      contract,
      release,
      observation(),
      now,
    );
    recomputed.records[0].databaseZoneCount = 1;
    const { attestationDigest: _discarded, ...unsigned } = recomputed;
    void _discarded;
    recomputed.attestationDigest = sha256(unsigned);
    expect(() =>
      verifyPreparedAttestation(recomputed, contract, release, now),
    ).toThrow("no satisface");
  });
});
