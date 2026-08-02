import { createHash } from "node:crypto";

export type ProviderCredentialContractSource = {
  schemaVersion: number;
  contractId: string;
  requiredRegions: string[];
  requiredIntegrationKinds: Array<"bank" | "tax">;
  requiredControls: string[];
  maximumObservationAgeMinutes: number;
  maximumRotationAgeDays: number;
  minimumRemainingLifetimeSeconds: number;
};

export type ProviderCredentialContract = ProviderCredentialContractSource & {
  contractDigest: string;
};

export type ProviderCredentialRelease = {
  releaseId: string;
  manifestSha256: string;
};

type RotationObservation = {
  integrationKind: "bank" | "tax";
  previousVersionSha256: string;
  activeVersionSha256: string;
  rotatedAt: string;
  activeExpiresAt: string;
};

type RegionObservation = {
  dataRegion: string;
  brokerProvider: string;
  keyStoreProvider: string;
  workloadIdentityProvider: string;
  controls: Record<string, boolean>;
  rotations: RotationObservation[];
  evidenceUrl: string;
  observedAt: string;
};

export type ProviderCredentialObservation = {
  schemaVersion: number;
  source: string;
  environment: "staging" | "production";
  attestationId: string;
  contractDigest: string;
  releaseId: string;
  releaseManifestSha256: string;
  regions: RegionObservation[];
};

export type ProviderCredentialEvidenceRecord = {
  measurementSource: string;
  environment: "staging" | "production";
  attestationId: string;
  evidenceDigest: string;
  dataRegion: string;
  brokerProvider: string;
  keyStoreProvider: string;
  workloadIdentityProvider: string;
  brokerRegionScoped: boolean;
  workloadIdentityVerified: boolean;
  crossOrganizationDenied: boolean;
  crossRegionDenied: boolean;
  previousVersionRevoked: boolean;
  auditRedactionVerified: boolean;
  rotations: RotationObservation[];
  evidenceUrl: string;
  observedAt: string;
};

export type PreparedProviderCredentialAttestation = {
  schemaVersion: 1;
  attestationDigest: string;
  contractDigest: string;
  releaseId: string;
  releaseManifestSha256: string;
  records: ProviderCredentialEvidenceRecord[];
};

const identifier = /^[a-z0-9][a-z0-9._-]{2,127}$/u;
const digestPattern = /^[0-9a-f]{64}$/u;
const controlNames = [
  "brokerRegionScoped",
  "workloadIdentityVerified",
  "crossOrganizationDenied",
  "crossRegionDenied",
  "previousVersionRevoked",
  "auditRedactionVerified",
] as const;
const integrationKinds = ["bank", "tax"] as const;

function fail(message: string): never {
  throw new Error(`Provider credential attestation: ${message}`);
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonicalize(child)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function providerCredentialSha256(value: unknown): string {
  return createHash("sha256").update(canonicalize(value)).digest("hex");
}

function assertNoSensitiveFields(value: unknown, path = "observation"): void {
  if (Array.isArray(value)) {
    value.forEach((child, index) =>
      assertNoSensitiveFields(child, `${path}[${index}]`),
    );
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (
      /(password|secret|token|credential(?!s?$)|api.?key|private.?key)/iu
        .test(key)
    ) {
      fail(`campo sensible prohibido en ${path}.${key}`);
    }
    assertNoSensitiveFields(child, `${path}.${key}`);
  }
}

function assertIdentifiers(values: string[], label: string): void {
  if (values.length !== new Set(values).size) fail(`${label} contiene duplicados`);
  if (values.some((value) => !identifier.test(value))) {
    fail(`${label} contiene un identificador inválido`);
  }
}

function assertExactKeys(
  value: object,
  expected: readonly string[],
  path: string,
): void {
  const actual = Object.keys(value);
  const unexpected = actual.find((key) => !expected.includes(key));
  const missing = expected.find((key) => !actual.includes(key));
  if (unexpected || missing || actual.length !== expected.length) {
    fail(`${path} contiene campos extra o faltantes`);
  }
}

function exactSet(actual: string[], expected: readonly string[]): boolean {
  return [...actual].sort().join(",") === [...expected].sort().join(",");
}

function validTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/u
    .test(value);
}

function validEvidenceUrl(
  value: string,
  environment: "staging" | "production",
): boolean {
  if (value.length > 1000) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    (url.protocol === "https:" ||
      (environment === "staging" && url.protocol === "ci:")) &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash
  );
}

export function buildProviderCredentialContract(
  source: ProviderCredentialContractSource,
): ProviderCredentialContract {
  assertExactKeys(source, [
    "schemaVersion",
    "contractId",
    "requiredRegions",
    "requiredIntegrationKinds",
    "requiredControls",
    "maximumObservationAgeMinutes",
    "maximumRotationAgeDays",
    "minimumRemainingLifetimeSeconds",
  ], "contract");
  if (source.schemaVersion !== 1) fail("schemaVersion no soportado");
  if (!identifier.test(source.contractId)) fail("contractId inválido");
  assertIdentifiers(source.requiredRegions, "requiredRegions");
  if (
    !exactSet(
      source.requiredRegions,
      ["south-america-west", "north-america"],
    )
  ) {
    fail("el contrato debe cubrir exactamente ambas regiones");
  }
  if (!exactSet(source.requiredIntegrationKinds, integrationKinds)) {
    fail("el contrato debe cubrir banco y tributación");
  }
  if (!exactSet(source.requiredControls, controlNames)) {
    fail("el conjunto de controles está incompleto");
  }
  if (
    source.maximumObservationAgeMinutes < 5 ||
    source.maximumObservationAgeMinutes > 1440 ||
    source.maximumRotationAgeDays < 1 ||
    source.maximumRotationAgeDays > 365 ||
    source.minimumRemainingLifetimeSeconds < 30 ||
    source.minimumRemainingLifetimeSeconds > 3600
  ) {
    fail("los límites temporales están fuera de rango");
  }
  return { ...source, contractDigest: providerCredentialSha256(source) };
}

function validatedRecords(
  contract: ProviderCredentialContract,
  release: ProviderCredentialRelease,
  observation: ProviderCredentialObservation,
  now: Date,
): ProviderCredentialEvidenceRecord[] {
  assertNoSensitiveFields(observation);
  assertExactKeys(observation, [
    "schemaVersion",
    "source",
    "environment",
    "attestationId",
    "contractDigest",
    "releaseId",
    "releaseManifestSha256",
    "regions",
  ], "observation");
  if (observation.schemaVersion !== 1) fail("schemaVersion no soportado");
  if (!["staging", "production"].includes(observation.environment)) {
    fail("environment no soportado");
  }
  if (!identifier.test(observation.source)) fail("source inválido");
  if (!identifier.test(observation.attestationId)) fail("attestationId inválido");
  if (
    observation.contractDigest !== contract.contractDigest ||
    observation.releaseId !== release.releaseId ||
    observation.releaseManifestSha256 !== release.manifestSha256 ||
    !digestPattern.test(release.manifestSha256)
  ) {
    fail("la observación no corresponde al contrato y release desplegados");
  }
  const requiredRegions = observation.environment === "production"
    ? contract.requiredRegions
    : ["south-america-west"];
  assertIdentifiers(
    observation.regions.map((region) => region.dataRegion),
    "regions",
  );
  if (
    !exactSet(
      observation.regions.map((region) => region.dataRegion),
      requiredRegions,
    )
  ) {
    fail("faltan regiones requeridas o existen regiones no declaradas");
  }

  const evidenceDigest = providerCredentialSha256({
    contractDigest: contract.contractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
  });
  return observation.regions.map((region) => {
    assertExactKeys(region, [
      "dataRegion",
      "brokerProvider",
      "keyStoreProvider",
      "workloadIdentityProvider",
      "controls",
      "rotations",
      "evidenceUrl",
      "observedAt",
    ], `${region.dataRegion}.region`);
    assertExactKeys(
      region.controls,
      contract.requiredControls,
      `${region.dataRegion}.controls`,
    );
    for (const provider of [
      region.brokerProvider,
      region.keyStoreProvider,
      region.workloadIdentityProvider,
    ]) {
      if (!identifier.test(provider)) fail("proveedor de evidencia inválido");
    }
    for (const control of contract.requiredControls) {
      if (region.controls[control] !== true) {
        fail(`${region.dataRegion} no demuestra ${control}`);
      }
    }
    if (
      Object.keys(region.controls).some(
        (control) => !contract.requiredControls.includes(control),
      )
    ) {
      fail(`${region.dataRegion} contiene un control no declarado`);
    }
    if (
      !exactSet(
        region.rotations.map((rotation) => rotation.integrationKind),
        contract.requiredIntegrationKinds,
      )
    ) {
      fail(`${region.dataRegion} no demuestra ambas rotaciones`);
    }
    const observedAt = new Date(region.observedAt);
    const observationAge =
      (now.getTime() - observedAt.getTime()) / 60_000;
    if (
      !validTimestamp(region.observedAt) ||
      Number.isNaN(observedAt.getTime()) ||
      observationAge < -5 ||
      observationAge > contract.maximumObservationAgeMinutes
    ) {
      fail(`${region.dataRegion} tiene evidencia vencida o futura`);
    }
    for (const rotation of region.rotations) {
      assertExactKeys(rotation, [
        "integrationKind",
        "previousVersionSha256",
        "activeVersionSha256",
        "rotatedAt",
        "activeExpiresAt",
      ], `${region.dataRegion}.rotation`);
      if (
        !digestPattern.test(rotation.previousVersionSha256) ||
        !digestPattern.test(rotation.activeVersionSha256) ||
        rotation.previousVersionSha256 === rotation.activeVersionSha256
      ) {
        fail(`${region.dataRegion} no demuestra cambio de versión`);
      }
      const rotatedAt = new Date(rotation.rotatedAt);
      const expiresAt = new Date(rotation.activeExpiresAt);
      const rotationAge =
        (observedAt.getTime() - rotatedAt.getTime()) / 86_400_000;
      const remainingLifetime =
        (expiresAt.getTime() - observedAt.getTime()) / 1_000;
      if (
        !validTimestamp(rotation.rotatedAt) ||
        !validTimestamp(rotation.activeExpiresAt) ||
        Number.isNaN(rotatedAt.getTime()) ||
        Number.isNaN(expiresAt.getTime()) ||
        rotationAge < 0 ||
        rotationAge > contract.maximumRotationAgeDays ||
        remainingLifetime < contract.minimumRemainingLifetimeSeconds
      ) {
        fail(`${region.dataRegion} tiene rotación vencida o inválida`);
      }
    }
    if (!validEvidenceUrl(region.evidenceUrl, observation.environment)) {
      fail(`${region.dataRegion} tiene evidenceUrl inválida`);
    }
    return {
      measurementSource: observation.source,
      environment: observation.environment,
      attestationId: observation.attestationId,
      evidenceDigest,
      dataRegion: region.dataRegion,
      brokerProvider: region.brokerProvider,
      keyStoreProvider: region.keyStoreProvider,
      workloadIdentityProvider: region.workloadIdentityProvider,
      brokerRegionScoped: region.controls.brokerRegionScoped,
      workloadIdentityVerified: region.controls.workloadIdentityVerified,
      crossOrganizationDenied: region.controls.crossOrganizationDenied,
      crossRegionDenied: region.controls.crossRegionDenied,
      previousVersionRevoked: region.controls.previousVersionRevoked,
      auditRedactionVerified: region.controls.auditRedactionVerified,
      rotations: region.rotations.map((rotation) => ({ ...rotation })),
      evidenceUrl: region.evidenceUrl,
      observedAt: observedAt.toISOString(),
    };
  });
}

export function prepareProviderCredentialAttestation(
  contract: ProviderCredentialContract,
  release: ProviderCredentialRelease,
  observation: ProviderCredentialObservation,
  now = new Date(),
): PreparedProviderCredentialAttestation {
  const records = validatedRecords(contract, release, observation, now);
  const unsigned = {
    schemaVersion: 1 as const,
    contractDigest: contract.contractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
    records,
  };
  return {
    ...unsigned,
    attestationDigest: providerCredentialSha256(unsigned),
  };
}

export function verifyPreparedProviderCredentialAttestation(
  attestation: PreparedProviderCredentialAttestation,
  contract: ProviderCredentialContract,
  release: ProviderCredentialRelease,
  now = new Date(),
): void {
  assertExactKeys(attestation, [
    "schemaVersion",
    "attestationDigest",
    "contractDigest",
    "releaseId",
    "releaseManifestSha256",
    "records",
  ], "attestation");
  for (const record of attestation.records) {
    assertExactKeys(record, [
      "measurementSource",
      "environment",
      "attestationId",
      "evidenceDigest",
      "dataRegion",
      "brokerProvider",
      "keyStoreProvider",
      "workloadIdentityProvider",
      "brokerRegionScoped",
      "workloadIdentityVerified",
      "crossOrganizationDenied",
      "crossRegionDenied",
      "previousVersionRevoked",
      "auditRedactionVerified",
      "rotations",
      "evidenceUrl",
      "observedAt",
    ], `${record.dataRegion}.record`);
  }
  const { attestationDigest, ...unsigned } = attestation;
  if (
    !digestPattern.test(attestationDigest) ||
    providerCredentialSha256(unsigned) !== attestationDigest
  ) {
    fail("el artefacto preparado fue alterado");
  }
  if (attestation.records.length === 0) {
    fail("el artefacto no contiene regiones");
  }
  const first = attestation.records[0];
  if (
    attestation.records.some(
      (record) =>
        record.measurementSource !== first.measurementSource ||
        record.environment !== first.environment ||
        record.attestationId !== first.attestationId,
    )
  ) {
    fail("los registros no comparten identidad de atestación");
  }
  const observation: ProviderCredentialObservation = {
    schemaVersion: attestation.schemaVersion,
    source: first.measurementSource,
    environment: first.environment,
    attestationId: first.attestationId,
    contractDigest: attestation.contractDigest,
    releaseId: attestation.releaseId,
    releaseManifestSha256: attestation.releaseManifestSha256,
    regions: attestation.records.map((record) => ({
      dataRegion: record.dataRegion,
      brokerProvider: record.brokerProvider,
      keyStoreProvider: record.keyStoreProvider,
      workloadIdentityProvider: record.workloadIdentityProvider,
      controls: {
        brokerRegionScoped: record.brokerRegionScoped,
        workloadIdentityVerified: record.workloadIdentityVerified,
        crossOrganizationDenied: record.crossOrganizationDenied,
        crossRegionDenied: record.crossRegionDenied,
        previousVersionRevoked: record.previousVersionRevoked,
        auditRedactionVerified: record.auditRedactionVerified,
      },
      rotations: record.rotations,
      evidenceUrl: record.evidenceUrl,
      observedAt: record.observedAt,
    })),
  };
  const records = validatedRecords(contract, release, observation, now);
  if (
    records.some(
      (record, index) =>
        record.evidenceDigest !== attestation.records[index]?.evidenceDigest,
    )
  ) {
    fail("el artefacto no pertenece a la topología desplegada");
  }
}

export function providerCredentialEvidenceVariables(
  record: ProviderCredentialEvidenceRecord,
): Record<string, string> {
  const bank = record.rotations.find(
    (rotation) => rotation.integrationKind === "bank",
  );
  const tax = record.rotations.find(
    (rotation) => rotation.integrationKind === "tax",
  );
  if (!bank || !tax) fail("el registro no contiene ambas rotaciones");
  return {
    measurement_source: record.measurementSource,
    requested_environment: record.environment,
    requested_data_region: record.dataRegion,
    requested_attestation_id: record.attestationId,
    requested_evidence_digest: record.evidenceDigest,
    requested_broker_provider: record.brokerProvider,
    requested_key_store_provider: record.keyStoreProvider,
    requested_workload_identity_provider: record.workloadIdentityProvider,
    requested_broker_region_scoped: String(record.brokerRegionScoped),
    requested_workload_identity_verified:
      String(record.workloadIdentityVerified),
    requested_cross_organization_denied:
      String(record.crossOrganizationDenied),
    requested_cross_region_denied: String(record.crossRegionDenied),
    requested_previous_version_revoked:
      String(record.previousVersionRevoked),
    requested_audit_redaction_verified:
      String(record.auditRedactionVerified),
    requested_bank_previous_version_sha256: bank.previousVersionSha256,
    requested_bank_active_version_sha256: bank.activeVersionSha256,
    requested_bank_rotated_at: bank.rotatedAt,
    requested_bank_active_expires_at: bank.activeExpiresAt,
    requested_tax_previous_version_sha256: tax.previousVersionSha256,
    requested_tax_active_version_sha256: tax.activeVersionSha256,
    requested_tax_rotated_at: tax.rotatedAt,
    requested_tax_active_expires_at: tax.activeExpiresAt,
    requested_evidence_url: record.evidenceUrl,
    requested_observed_at: record.observedAt,
  };
}
