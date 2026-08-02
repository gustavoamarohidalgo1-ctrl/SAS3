import { sha256, type ReleaseIdentity } from "./infrastructure-attestation";

export type DrRecoveryContractSource = {
  schemaVersion: number;
  contractId: string;
  requiredRegions: string[];
  productionRecoveryModes: string[];
  rtoTargetSeconds: number;
  rpoTargetSeconds: number;
  requiredControls: string[];
  maximumObservationAgeMinutes: number;
};

export type DrRecoveryContract = DrRecoveryContractSource & {
  infrastructureContractDigest: string;
  contractDigest: string;
};

export type DrObservation = {
  schemaVersion: number;
  source: string;
  environment: "staging" | "production";
  attestationId: string;
  contractDigest: string;
  infrastructureContractDigest: string;
  releaseId: string;
  releaseManifestSha256: string;
  drills: Array<{
    dataRegion: string;
    recoveryMode: "logical_dump" | "pitr" | "regional_failover";
    incidentAt: string;
    recoveryPointAt: string;
    recoveryStartedAt: string;
    serviceValidatedAt: string;
    controls: Record<string, boolean>;
    datasetOrganizationCount: number;
    datasetInvoiceCount: number;
    evidenceUrl: string;
  }>;
};

export type DrEvidenceRecord = {
  measurementSource: string;
  environment: "staging" | "production";
  dataRegion: string;
  attestationId: string;
  recoveryTopologyDigest: string;
  recoveryMode: "logical_dump" | "pitr" | "regional_failover";
  incidentAt: string;
  recoveryPointAt: string;
  recoveryStartedAt: string;
  serviceValidatedAt: string;
  backupEncrypted: boolean;
  integrityVerified: boolean;
  isolationVerified: boolean;
  applicationSmokeVerified: boolean;
  datasetOrganizationCount: number;
  datasetInvoiceCount: number;
  evidenceUrl: string;
  rtoSeconds: number;
  rpoSeconds: number;
  objectivesMet: boolean;
};

export type PreparedDrAttestation = {
  schemaVersion: 1;
  attestationDigest: string;
  observationSource: string;
  contractDigest: string;
  infrastructureContractDigest: string;
  releaseId: string;
  releaseManifestSha256: string;
  records: DrEvidenceRecord[];
};

const identifier = /^[a-z0-9][a-z0-9._-]{2,63}$/u;
const digestPattern = /^[0-9a-f]{64}$/u;
const recoveryModes = ["logical_dump", "pitr", "regional_failover"] as const;
const controlNames = [
  "backupEncrypted",
  "integrityVerified",
  "isolationVerified",
  "applicationSmokeVerified",
] as const;

function fail(message: string): never {
  throw new Error(`DR attestation: ${message}`);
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
    if (/(password|secret|token|credential|api.?key|private.?key)/iu.test(key)) {
      fail(`campo sensible prohibido en ${path}.${key}`);
    }
    assertNoSensitiveFields(child, `${path}.${key}`);
  }
}

function assertExactSet(actual: string[], expected: string[], label: string): void {
  if (
    actual.length !== new Set(actual).size ||
    [...actual].sort().join(",") !== [...expected].sort().join(",")
  ) {
    fail(`${label} no coincide con el contrato`);
  }
}

function parseTimestamp(value: string, label: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString() !== value) {
    fail(`${label} debe ser un timestamp ISO-8601 UTC canónico`);
  }
  return parsed;
}

function assertSafeEvidenceUrl(
  value: string,
  environment: "staging" | "production",
  label: string,
): void {
  if (value.length > 1000) fail(`${label} excede el tamaño permitido`);
  if (environment === "staging" && value.startsWith("ci://")) return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(`${label} no es una URL válida`);
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    fail(`${label} debe usar HTTPS sin credenciales, query ni fragmento`);
  }
}

export function buildDrRecoveryContract(
  source: DrRecoveryContractSource,
  infrastructureContractDigest: string,
): DrRecoveryContract {
  if (source.schemaVersion !== 1) fail("schemaVersion no soportado");
  if (!identifier.test(source.contractId)) fail("contractId inválido");
  if (!digestPattern.test(infrastructureContractDigest)) {
    fail("digest del contrato de infraestructura inválido");
  }
  assertExactSet(
    source.requiredRegions,
    ["south-america-west", "north-america"],
    "requiredRegions",
  );
  assertExactSet(
    source.productionRecoveryModes,
    ["pitr", "regional_failover"],
    "productionRecoveryModes",
  );
  assertExactSet(source.requiredControls, [...controlNames], "requiredControls");
  if (source.rtoTargetSeconds !== 3600 || source.rpoTargetSeconds !== 300) {
    fail("los objetivos deben conservar RTO < 3600 y RPO < 300");
  }
  if (
    !Number.isInteger(source.maximumObservationAgeMinutes) ||
    source.maximumObservationAgeMinutes < 5 ||
    source.maximumObservationAgeMinutes > 10_080
  ) {
    fail("maximumObservationAgeMinutes debe estar entre 5 y 10080");
  }
  const unsigned = { ...source, infrastructureContractDigest };
  return { ...unsigned, contractDigest: sha256(unsigned) };
}

function recoveryTopologyDigest(
  contract: DrRecoveryContract,
  release: ReleaseIdentity,
): string {
  return sha256({
    contractDigest: contract.contractDigest,
    infrastructureContractDigest: contract.infrastructureContractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
  });
}

function validateDrillDatasetCounts(drill: DrObservation["drills"][number]) {
  if (
    !Number.isSafeInteger(drill.datasetOrganizationCount) ||
    drill.datasetOrganizationCount < 0 ||
    !Number.isSafeInteger(drill.datasetInvoiceCount) ||
    drill.datasetInvoiceCount < 0
  ) {
    fail(`${drill.dataRegion} tiene conteos de dataset inválidos`);
  }
}

function validateDrill(
  contract: DrRecoveryContract,
  environment: "staging" | "production",
  drill: DrObservation["drills"][number],
  now: Date,
): Omit<
  DrEvidenceRecord,
  "measurementSource" | "environment" | "attestationId" | "recoveryTopologyDigest"
> {
  if (!identifier.test(drill.dataRegion)) fail("dataRegion inválida");
  if (!recoveryModes.includes(drill.recoveryMode)) {
    fail(`${drill.dataRegion} tiene recoveryMode inválido`);
  }
  if (
    environment === "production" &&
    !contract.productionRecoveryModes.includes(drill.recoveryMode)
  ) {
    fail(`${drill.dataRegion} no usa PITR o failover regional`);
  }
  assertExactSet(
    Object.keys(drill.controls),
    contract.requiredControls,
    `${drill.dataRegion}.controls`,
  );
  for (const [name, value] of Object.entries(drill.controls)) {
    if (typeof value !== "boolean") {
      fail(`${drill.dataRegion}.controls.${name} no es booleano`);
    }
  }
  validateDrillDatasetCounts(drill);
  const incidentAt = parseTimestamp(
    drill.incidentAt,
    `${drill.dataRegion}.incidentAt`,
  );
  const recoveryPointAt = parseTimestamp(
    drill.recoveryPointAt,
    `${drill.dataRegion}.recoveryPointAt`,
  );
  const recoveryStartedAt = parseTimestamp(
    drill.recoveryStartedAt,
    `${drill.dataRegion}.recoveryStartedAt`,
  );
  const serviceValidatedAt = parseTimestamp(
    drill.serviceValidatedAt,
    `${drill.dataRegion}.serviceValidatedAt`,
  );
  const ageMinutes = (now.getTime() - incidentAt.getTime()) / 60_000;
  if (
    ageMinutes < -5 ||
    ageMinutes > contract.maximumObservationAgeMinutes ||
    serviceValidatedAt.getTime() > now.getTime() + 5 * 60_000
  ) {
    fail(`${drill.dataRegion} tiene evidencia vencida o futura`);
  }
  if (
    recoveryPointAt > incidentAt ||
    recoveryStartedAt < incidentAt ||
    serviceValidatedAt < recoveryStartedAt ||
    serviceValidatedAt.getTime() > incidentAt.getTime() + 7 * 86_400_000 ||
    recoveryPointAt.getTime() < incidentAt.getTime() - 7 * 86_400_000
  ) {
    fail(`${drill.dataRegion} tiene una secuencia temporal inválida`);
  }
  assertSafeEvidenceUrl(
    drill.evidenceUrl,
    environment,
    `${drill.dataRegion}.evidenceUrl`,
  );
  const rtoSeconds =
    (serviceValidatedAt.getTime() - incidentAt.getTime()) / 1000;
  const rpoSeconds =
    (incidentAt.getTime() - recoveryPointAt.getTime()) / 1000;
  const backupEncrypted = drill.controls.backupEncrypted;
  const integrityVerified = drill.controls.integrityVerified;
  const isolationVerified = drill.controls.isolationVerified;
  const applicationSmokeVerified = drill.controls.applicationSmokeVerified;
  const objectivesMet =
    rtoSeconds < contract.rtoTargetSeconds &&
    rpoSeconds < contract.rpoTargetSeconds &&
    integrityVerified &&
    isolationVerified &&
    applicationSmokeVerified &&
    (environment !== "production" ||
      (backupEncrypted &&
        drill.datasetOrganizationCount > 0 &&
        drill.datasetInvoiceCount > 0));
  return {
    dataRegion: drill.dataRegion,
    recoveryMode: drill.recoveryMode,
    incidentAt: incidentAt.toISOString(),
    recoveryPointAt: recoveryPointAt.toISOString(),
    recoveryStartedAt: recoveryStartedAt.toISOString(),
    serviceValidatedAt: serviceValidatedAt.toISOString(),
    backupEncrypted,
    integrityVerified,
    isolationVerified,
    applicationSmokeVerified,
    datasetOrganizationCount: drill.datasetOrganizationCount,
    datasetInvoiceCount: drill.datasetInvoiceCount,
    evidenceUrl: drill.evidenceUrl,
    rtoSeconds,
    rpoSeconds,
    objectivesMet,
  };
}

export function prepareDrAttestation(
  contract: DrRecoveryContract,
  release: ReleaseIdentity,
  observation: DrObservation,
  now = new Date(),
): PreparedDrAttestation {
  assertNoSensitiveFields(observation);
  if (observation.schemaVersion !== 1) fail("schemaVersion no soportado");
  if (!["staging", "production"].includes(observation.environment)) {
    fail("environment inválido");
  }
  if (!identifier.test(observation.source)) fail("source inválido");
  if (!identifier.test(observation.attestationId)) fail("attestationId inválido");
  if (
    observation.contractDigest !== contract.contractDigest ||
    observation.infrastructureContractDigest !==
      contract.infrastructureContractDigest
  ) {
    fail("la observación no corresponde a los contratos desplegados");
  }
  if (
    observation.releaseId !== release.releaseId ||
    observation.releaseManifestSha256 !== release.manifestSha256 ||
    !digestPattern.test(release.manifestSha256)
  ) {
    fail("la observación no corresponde a la release desplegada");
  }
  const requiredRegions =
    observation.environment === "production"
      ? contract.requiredRegions
      : ["south-america-west"];
  assertExactSet(
    observation.drills.map((drill) => drill.dataRegion),
    requiredRegions,
    "drills",
  );
  const topologyDigest = recoveryTopologyDigest(contract, release);
  const measurementSource = `dr-${sha256({
    source: observation.source,
    attestationId: observation.attestationId,
    recoveryTopologyDigest: topologyDigest,
  }).slice(0, 48)}`;
  const records = observation.drills.map((drill) => ({
    measurementSource,
    environment: observation.environment,
    attestationId: observation.attestationId,
    recoveryTopologyDigest: topologyDigest,
    ...validateDrill(contract, observation.environment, drill, now),
  }));
  const unsigned = {
    schemaVersion: 1 as const,
    observationSource: observation.source,
    contractDigest: contract.contractDigest,
    infrastructureContractDigest: contract.infrastructureContractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
    records,
  };
  return { ...unsigned, attestationDigest: sha256(unsigned) };
}

export function verifyPreparedDrAttestation(
  attestation: PreparedDrAttestation,
  contract: DrRecoveryContract,
  release: ReleaseIdentity,
  now = new Date(),
): void {
  const { attestationDigest, ...unsigned } = attestation;
  if (!digestPattern.test(attestationDigest) || sha256(unsigned) !== attestationDigest) {
    fail("el artefacto preparado fue alterado");
  }
  if (
    attestation.contractDigest !== contract.contractDigest ||
    attestation.infrastructureContractDigest !==
      contract.infrastructureContractDigest ||
    attestation.releaseId !== release.releaseId ||
    attestation.releaseManifestSha256 !== release.manifestSha256
  ) {
    fail("el artefacto no pertenece a los contratos y release actuales");
  }
  if (attestation.records.length === 0) fail("el artefacto no contiene regiones");
  const environment = attestation.records[0].environment;
  if (!["staging", "production"].includes(environment)) {
    fail("environment preparado inválido");
  }
  const requiredRegions =
    environment === "production"
      ? contract.requiredRegions
      : ["south-america-west"];
  assertExactSet(
    attestation.records.map((record) => record.dataRegion),
    requiredRegions,
    "records",
  );
  const expectedTopologyDigest = recoveryTopologyDigest(contract, release);
  const first = attestation.records[0];
  const expectedMeasurementSource = `dr-${sha256({
    source: attestation.observationSource,
    attestationId: first.attestationId,
    recoveryTopologyDigest: expectedTopologyDigest,
  }).slice(0, 48)}`;
  if (
    !identifier.test(attestation.observationSource) ||
    !identifier.test(first.measurementSource) ||
    !identifier.test(first.attestationId) ||
    first.measurementSource !== expectedMeasurementSource
  ) {
    fail("la identidad preparada es inválida");
  }
  for (const record of attestation.records) {
    if (
      record.environment !== environment ||
      record.measurementSource !== first.measurementSource ||
      record.attestationId !== first.attestationId ||
      record.recoveryTopologyDigest !== expectedTopologyDigest
    ) {
      fail("los registros no comparten identidad y topología");
    }
    const validated = validateDrill(
      contract,
      environment,
      {
        dataRegion: record.dataRegion,
        recoveryMode: record.recoveryMode,
        incidentAt: record.incidentAt,
        recoveryPointAt: record.recoveryPointAt,
        recoveryStartedAt: record.recoveryStartedAt,
        serviceValidatedAt: record.serviceValidatedAt,
        controls: {
          backupEncrypted: record.backupEncrypted,
          integrityVerified: record.integrityVerified,
          isolationVerified: record.isolationVerified,
          applicationSmokeVerified: record.applicationSmokeVerified,
        },
        datasetOrganizationCount: record.datasetOrganizationCount,
        datasetInvoiceCount: record.datasetInvoiceCount,
        evidenceUrl: record.evidenceUrl,
      },
      now,
    );
    if (
      validated.rtoSeconds !== record.rtoSeconds ||
      validated.rpoSeconds !== record.rpoSeconds ||
      validated.objectivesMet !== record.objectivesMet
    ) {
      fail(`${record.dataRegion} contiene resultados derivados inválidos`);
    }
  }
}

export function drEvidenceVariables(
  record: DrEvidenceRecord,
): Record<string, string> {
  return {
    measurement_source: record.measurementSource,
    requested_environment: record.environment,
    requested_data_region: record.dataRegion,
    requested_recovery_mode: record.recoveryMode,
    requested_incident_at: record.incidentAt,
    requested_recovery_point_at: record.recoveryPointAt,
    requested_recovery_started_at: record.recoveryStartedAt,
    requested_service_validated_at: record.serviceValidatedAt,
    requested_backup_encrypted: String(record.backupEncrypted),
    requested_integrity_verified: String(record.integrityVerified),
    requested_isolation_verified: String(record.isolationVerified),
    requested_application_smoke_verified: String(
      record.applicationSmokeVerified,
    ),
    requested_dataset_organization_count: String(
      record.datasetOrganizationCount,
    ),
    requested_dataset_invoice_count: String(record.datasetInvoiceCount),
    requested_evidence_url: record.evidenceUrl,
  };
}
