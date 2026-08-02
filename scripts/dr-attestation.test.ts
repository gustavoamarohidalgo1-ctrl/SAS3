import { describe, expect, it } from "vitest";
import source from "../config/dr-recovery-contract.json";
import {
  buildDrRecoveryContract,
  drEvidenceVariables,
  prepareDrAttestation,
  verifyPreparedDrAttestation,
  type DrObservation,
  type DrRecoveryContractSource,
} from "./dr-attestation";

const infrastructureContractDigest = "b".repeat(64);
const contract = buildDrRecoveryContract(
  source as DrRecoveryContractSource,
  infrastructureContractDigest,
);
const release = {
  releaseId: "release-2031.1",
  manifestSha256: "a".repeat(64),
};
const now = new Date("2031-01-02T00:00:00.000Z");

function observation(): DrObservation {
  return {
    schemaVersion: 1,
    source: "provider-dr-pipeline-v1",
    environment: "production",
    attestationId: "drill-2031-q1",
    contractDigest: contract.contractDigest,
    infrastructureContractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
    drills: [
      {
        dataRegion: "south-america-west",
        recoveryMode: "pitr",
        incidentAt: "2031-01-01T22:00:00.000Z",
        recoveryPointAt: "2031-01-01T21:57:00.000Z",
        recoveryStartedAt: "2031-01-01T22:02:00.000Z",
        serviceValidatedAt: "2031-01-01T22:40:00.000Z",
        controls: {
          backupEncrypted: true,
          integrityVerified: true,
          isolationVerified: true,
          applicationSmokeVerified: true,
        },
        datasetOrganizationCount: 2000,
        datasetInvoiceCount: 10_000_000,
        evidenceUrl: "https://evidence.example/dr/south",
      },
      {
        dataRegion: "north-america",
        recoveryMode: "regional_failover",
        incidentAt: "2031-01-01T22:05:00.000Z",
        recoveryPointAt: "2031-01-01T22:01:00.000Z",
        recoveryStartedAt: "2031-01-01T22:07:00.000Z",
        serviceValidatedAt: "2031-01-01T22:50:00.000Z",
        controls: {
          backupEncrypted: true,
          integrityVerified: true,
          isolationVerified: true,
          applicationSmokeVerified: true,
        },
        datasetOrganizationCount: 2000,
        datasetInvoiceCount: 10_000_000,
        evidenceUrl: "https://evidence.example/dr/north",
      },
    ],
  };
}

describe("contrato de atestación DR", () => {
  it("prepara dos regiones y deriva RTO/RPO sin aceptarlos como entrada", () => {
    const prepared = prepareDrAttestation(contract, release, observation(), now);
    expect(prepared.records).toHaveLength(2);
    expect(prepared.records[0].rtoSeconds).toBe(2400);
    expect(prepared.records[0].rpoSeconds).toBe(180);
    expect(prepared.records.every((record) => record.objectivesMet)).toBe(true);
    expect(new Set(
      prepared.records.map((record) => record.recoveryTopologyDigest),
    ).size).toBe(1);
    expect(prepared.records[0].measurementSource).toMatch(/^dr-[0-9a-f]{48}$/u);
    expect(
      Object.keys(drEvidenceVariables(prepared.records[0])),
    ).toHaveLength(15);
    expect(() =>
      verifyPreparedDrAttestation(prepared, contract, release, now),
    ).not.toThrow();
  });

  it("acepta y marca una brecha para que el fallo también quede registrado", () => {
    const input = observation();
    input.drills[1].controls.integrityVerified = false;
    input.drills[1].serviceValidatedAt = "2031-01-01T23:20:00.000Z";
    const prepared = prepareDrAttestation(contract, release, input, now);
    expect(prepared.records[1].rtoSeconds).toBe(4500);
    expect(prepared.records[1].objectivesMet).toBe(false);
  });

  it("rechaza regiones faltantes, dump lógico y controles desconocidos", () => {
    const missing = observation();
    missing.drills.pop();
    expect(() =>
      prepareDrAttestation(contract, release, missing, now),
    ).toThrow("drills");

    const logical = observation();
    logical.drills[0].recoveryMode = "logical_dump";
    expect(() =>
      prepareDrAttestation(contract, release, logical, now),
    ).toThrow("PITR");

    const unknown = observation();
    unknown.drills[0].controls.manualApproval = true;
    expect(() =>
      prepareDrAttestation(contract, release, unknown, now),
    ).toThrow("controls");
  });

  it("rechaza secuencias imposibles, evidencia vencida y URLs ambiguas", () => {
    const impossible = observation();
    impossible.drills[0].recoveryPointAt = "2031-01-01T22:01:00.000Z";
    expect(() =>
      prepareDrAttestation(contract, release, impossible, now),
    ).toThrow("secuencia temporal");

    const stale = observation();
    stale.drills[0].incidentAt = "2030-12-20T22:00:00.000Z";
    expect(() =>
      prepareDrAttestation(contract, release, stale, now),
    ).toThrow("vencida");

    const unsafe = observation();
    unsafe.drills[0].evidenceUrl =
      "https://evidence.example/dr/south?token=forbidden";
    expect(() =>
      prepareDrAttestation(contract, release, unsafe, now),
    ).toThrow("query");
  });

  it("rechaza secretos, otra release y alteraciones posteriores", () => {
    const sensitive = observation() as DrObservation & { providerToken: string };
    sensitive.providerToken = "forbidden";
    expect(() =>
      prepareDrAttestation(contract, release, sensitive, now),
    ).toThrow("campo sensible");

    const wrongRelease = observation();
    wrongRelease.releaseId = "otra-release";
    expect(() =>
      prepareDrAttestation(contract, release, wrongRelease, now),
    ).toThrow("release");

    const prepared = prepareDrAttestation(
      contract,
      release,
      observation(),
      now,
    );
    prepared.records[0].rtoSeconds = 1;
    expect(() =>
      verifyPreparedDrAttestation(prepared, contract, release, now),
    ).toThrow("alterado");
  });
});
