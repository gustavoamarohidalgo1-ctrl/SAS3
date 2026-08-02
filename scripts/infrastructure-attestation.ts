import { createHash } from "node:crypto";

export type InfrastructureContractSource = {
  schemaVersion: number;
  contractId: string;
  requiredRegions: Array<{ dataRegion: string; countries: string[] }>;
  minimumApiZones: number;
  minimumDatabaseZones: number;
  requiredControls: string[];
  maximumObservationAgeMinutes: number;
};

export type InfrastructureContract = InfrastructureContractSource & {
  contractDigest: string;
};

export type ReleaseIdentity = {
  releaseId: string;
  manifestSha256: string;
};

type RegionObservation = {
  dataRegion: string;
  computeProvider: string;
  databaseProvider: string;
  apiZones: string[];
  databaseZones: string[];
  controls: Record<string, boolean>;
  evidenceUrl: string;
  observedAt: string;
};

export type InfrastructureObservation = {
  schemaVersion: number;
  source: string;
  environment: "staging" | "production";
  attestationId: string;
  contractDigest: string;
  releaseId: string;
  releaseManifestSha256: string;
  regions: RegionObservation[];
};

export type InfrastructureEvidenceRecord = {
  measurementSource: string;
  environment: "staging" | "production";
  dataRegion: string;
  attestationId: string;
  topologyDigest: string;
  computeProvider: string;
  databaseProvider: string;
  apiZoneCount: number;
  databaseZoneCount: number;
  loadBalancerHealthVerified: boolean;
  databaseHaVerified: boolean;
  pitrEnabled: boolean;
  backupsEncrypted: boolean;
  privateNetworkingEnabled: boolean;
  secretsRegionScoped: boolean;
  dataResidencyVerified: boolean;
  evidenceUrl: string;
  observedAt: string;
};

export type PreparedInfrastructureAttestation = {
  schemaVersion: 1;
  attestationDigest: string;
  contractDigest: string;
  releaseId: string;
  releaseManifestSha256: string;
  records: InfrastructureEvidenceRecord[];
};

const identifier = /^[a-z0-9][a-z0-9._-]{2,127}$/u;
const digestPattern = /^[0-9a-f]{64}$/u;
const countryPattern = /^[A-Z]{2}$/u;
const controlNames = [
  "loadBalancerHealthVerified",
  "databaseHaVerified",
  "pitrEnabled",
  "backupsEncrypted",
  "privateNetworkingEnabled",
  "secretsRegionScoped",
  "dataResidencyVerified",
] as const;

function fail(message: string): never {
  throw new Error(`Infrastructure attestation: ${message}`);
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

export function sha256(value: unknown): string {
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
      key !== "secretsRegionScoped" &&
      /(password|secret|token|credential|api.?key|private.?key)/iu.test(key)
    ) {
      fail(`campo sensible prohibido en ${path}.${key}`);
    }
    assertNoSensitiveFields(child, `${path}.${key}`);
  }
}

function assertUniqueIdentifiers(values: string[], label: string): void {
  if (values.length !== new Set(values).size) fail(`${label} contiene duplicados`);
  if (values.some((value) => !identifier.test(value))) {
    fail(`${label} contiene un identificador inválido`);
  }
}

export function buildInfrastructureContract(
  source: InfrastructureContractSource,
): InfrastructureContract {
  if (source.schemaVersion !== 1) fail("schemaVersion de contrato no soportado");
  if (!identifier.test(source.contractId)) fail("contractId inválido");
  if (source.requiredRegions.length !== 2) {
    fail("producción requiere exactamente dos regiones de datos");
  }
  assertUniqueIdentifiers(
    source.requiredRegions.map((region) => region.dataRegion),
    "requiredRegions",
  );
  for (const region of source.requiredRegions) {
    if (
      region.countries.length === 0 ||
      region.countries.some((country) => !countryPattern.test(country))
    ) {
      fail(`país inválido en ${region.dataRegion}`);
    }
  }
  const countries = source.requiredRegions.flatMap((region) => region.countries);
  if (
    countries.length !== new Set(countries).size ||
    [...countries].sort().join(",") !== "CL,CO,EC,MX,PE"
  ) {
    fail("el contrato debe asignar PE/CO/EC/CL/MX una sola vez");
  }
  if (source.minimumApiZones < 2 || source.minimumDatabaseZones < 2) {
    fail("API y base de datos requieren al menos dos zonas");
  }
  if (
    source.requiredControls.length !== controlNames.length ||
    controlNames.some((name) => !source.requiredControls.includes(name))
  ) {
    fail("el conjunto de controles obligatorios está incompleto");
  }
  if (
    source.maximumObservationAgeMinutes < 5 ||
    source.maximumObservationAgeMinutes > 1440
  ) {
    fail("la vigencia de observación debe estar entre 5 y 1440 minutos");
  }
  return { ...source, contractDigest: sha256(source) };
}

export function prepareInfrastructureAttestation(
  contract: InfrastructureContract,
  release: ReleaseIdentity,
  observation: InfrastructureObservation,
  now = new Date(),
): PreparedInfrastructureAttestation {
  assertNoSensitiveFields(observation);
  if (observation.schemaVersion !== 1) fail("schemaVersion no soportado");
  if (!identifier.test(observation.source)) fail("source inválido");
  if (!identifier.test(observation.attestationId)) fail("attestationId inválido");
  if (
    observation.contractDigest !== contract.contractDigest ||
    !digestPattern.test(observation.contractDigest)
  ) {
    fail("la observación no corresponde al contrato desplegado");
  }
  if (
    observation.releaseId !== release.releaseId ||
    observation.releaseManifestSha256 !== release.manifestSha256
  ) {
    fail("la observación no corresponde a la release desplegada");
  }
  if (!digestPattern.test(release.manifestSha256)) {
    fail("digest de release inválido");
  }
  const requiredRegions =
    observation.environment === "production"
      ? contract.requiredRegions.map((region) => region.dataRegion)
      : ["south-america-west"];
  const observedRegions = observation.regions.map((region) => region.dataRegion);
  assertUniqueIdentifiers(observedRegions, "regions");
  if (
    [...requiredRegions].sort().join(",") !==
    [...observedRegions].sort().join(",")
  ) {
    fail("faltan regiones requeridas o existen regiones no declaradas");
  }

  const records = observation.regions.map((region) => {
    if (!identifier.test(region.computeProvider)) fail("computeProvider inválido");
    if (!identifier.test(region.databaseProvider)) {
      fail("databaseProvider inválido");
    }
    assertUniqueIdentifiers(region.apiZones, `${region.dataRegion}.apiZones`);
    assertUniqueIdentifiers(
      region.databaseZones,
      `${region.dataRegion}.databaseZones`,
    );
    if (region.apiZones.length < contract.minimumApiZones) {
      fail(`${region.dataRegion} no cumple zonas mínimas de API`);
    }
    if (region.databaseZones.length < contract.minimumDatabaseZones) {
      fail(`${region.dataRegion} no cumple zonas mínimas de base de datos`);
    }
    for (const control of contract.requiredControls) {
      if (region.controls[control] !== true) {
        fail(`${region.dataRegion} no demuestra ${control}`);
      }
    }
    const unexpectedControls = Object.keys(region.controls).filter(
      (control) => !contract.requiredControls.includes(control),
    );
    if (unexpectedControls.length > 0) {
      fail(`control no declarado: ${unexpectedControls[0]}`);
    }
    const observedAt = new Date(region.observedAt);
    const ageMinutes = (now.getTime() - observedAt.getTime()) / 60_000;
    if (
      Number.isNaN(observedAt.getTime()) ||
      ageMinutes < -5 ||
      ageMinutes > contract.maximumObservationAgeMinutes
    ) {
      fail(`${region.dataRegion} tiene evidencia vencida o futura`);
    }
    const allowedEvidence = observation.environment === "production"
      ? /^https:\/\//u
      : /^(https:\/\/|ci:\/\/)/u;
    if (
      !allowedEvidence.test(region.evidenceUrl) ||
      region.evidenceUrl.length > 1000
    ) {
      fail(`${region.dataRegion} tiene evidenceUrl inválida`);
    }
    const deployedTopologyDigest = sha256({
      contractDigest: contract.contractDigest,
      releaseId: release.releaseId,
      releaseManifestSha256: release.manifestSha256,
    });
    return {
      measurementSource: observation.source,
      environment: observation.environment,
      dataRegion: region.dataRegion,
      attestationId: observation.attestationId,
      topologyDigest: deployedTopologyDigest,
      computeProvider: region.computeProvider,
      databaseProvider: region.databaseProvider,
      apiZoneCount: region.apiZones.length,
      databaseZoneCount: region.databaseZones.length,
      loadBalancerHealthVerified: region.controls.loadBalancerHealthVerified,
      databaseHaVerified: region.controls.databaseHaVerified,
      pitrEnabled: region.controls.pitrEnabled,
      backupsEncrypted: region.controls.backupsEncrypted,
      privateNetworkingEnabled: region.controls.privateNetworkingEnabled,
      secretsRegionScoped: region.controls.secretsRegionScoped,
      dataResidencyVerified: region.controls.dataResidencyVerified,
      evidenceUrl: region.evidenceUrl,
      observedAt: observedAt.toISOString(),
    };
  });
  const unsigned = {
    schemaVersion: 1 as const,
    contractDigest: contract.contractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
    records,
  };
  return { ...unsigned, attestationDigest: sha256(unsigned) };
}

export function verifyPreparedAttestation(
  attestation: PreparedInfrastructureAttestation,
  contract: InfrastructureContract,
  release: ReleaseIdentity,
  now = new Date(),
): void {
  const { attestationDigest, ...unsigned } = attestation;
  if (!digestPattern.test(attestationDigest) || sha256(unsigned) !== attestationDigest) {
    fail("el artefacto preparado fue alterado");
  }
  if (attestation.records.length < 1) fail("el artefacto no contiene regiones");
  if (
    attestation.contractDigest !== contract.contractDigest ||
    attestation.releaseId !== release.releaseId ||
    attestation.releaseManifestSha256 !== release.manifestSha256
  ) {
    fail("el artefacto preparado no pertenece al contrato y release actuales");
  }
  const expectedTopologyDigest = sha256({
    contractDigest: contract.contractDigest,
    releaseId: release.releaseId,
    releaseManifestSha256: release.manifestSha256,
  });
  const environment = attestation.records[0].environment;
  const requiredRegions = environment === "production"
    ? contract.requiredRegions.map((region) => region.dataRegion)
    : ["south-america-west"];
  const actualRegions = attestation.records.map((record) => record.dataRegion);
  assertUniqueIdentifiers(actualRegions, "records");
  if (
    [...requiredRegions].sort().join(",") !==
    [...actualRegions].sort().join(",")
  ) {
    fail("el artefacto preparado no contiene las regiones exactas");
  }
  const first = attestation.records[0];
  for (const record of attestation.records) {
    if (
      record.environment !== environment ||
      record.measurementSource !== first.measurementSource ||
      record.attestationId !== first.attestationId ||
      record.topologyDigest !== expectedTopologyDigest
    ) {
      fail("los registros preparados no comparten identidad y topología");
    }
    if (
      record.apiZoneCount < contract.minimumApiZones ||
      record.databaseZoneCount < contract.minimumDatabaseZones ||
      controlNames.some((control) => record[control] !== true)
    ) {
      fail(`${record.dataRegion} no satisface el contrato preparado`);
    }
    const observedAt = new Date(record.observedAt);
    const ageMinutes = (now.getTime() - observedAt.getTime()) / 60_000;
    if (
      Number.isNaN(observedAt.getTime()) ||
      ageMinutes < -5 ||
      ageMinutes > contract.maximumObservationAgeMinutes
    ) {
      fail(`${record.dataRegion} tiene evidencia preparada vencida o futura`);
    }
    const allowedEvidence = environment === "production"
      ? /^https:\/\//u
      : /^(https:\/\/|ci:\/\/)/u;
    if (!allowedEvidence.test(record.evidenceUrl)) {
      fail(`${record.dataRegion} tiene evidencia preparada inválida`);
    }
  }
}

export function infrastructureEvidenceVariables(
  record: InfrastructureEvidenceRecord,
): Record<string, string> {
  return {
    measurement_source: record.measurementSource,
    requested_environment: record.environment,
    requested_data_region: record.dataRegion,
    requested_attestation_id: record.attestationId,
    requested_topology_digest: record.topologyDigest,
    requested_compute_provider: record.computeProvider,
    requested_database_provider: record.databaseProvider,
    requested_api_zone_count: String(record.apiZoneCount),
    requested_database_zone_count: String(record.databaseZoneCount),
    requested_load_balancer_health_verified:
      String(record.loadBalancerHealthVerified),
    requested_database_ha_verified: String(record.databaseHaVerified),
    requested_pitr_enabled: String(record.pitrEnabled),
    requested_backups_encrypted: String(record.backupsEncrypted),
    requested_private_networking_enabled:
      String(record.privateNetworkingEnabled),
    requested_secrets_region_scoped: String(record.secretsRegionScoped),
    requested_data_residency_verified: String(record.dataResidencyVerified),
    requested_evidence_url: record.evidenceUrl,
    requested_observed_at: record.observedAt,
  };
}
