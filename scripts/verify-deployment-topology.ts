import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildDeploymentTopology,
  type DeploymentTopology,
} from "./deployment-topology";

function fail(message: string): never {
  throw new Error(`Deployment topology gate: ${message}`);
}

const root = process.cwd();
const topologyPath = join(root, "dist/deployment-topology.json");
const topology = JSON.parse(
  readFileSync(topologyPath, "utf8"),
) as DeploymentTopology;
const expected = buildDeploymentTopology(topology.releaseId);
if (JSON.stringify(topology) !== JSON.stringify(expected)) {
  fail("el inventario no corresponde al código fuente actual");
}
if (
  process.env.EXPECTED_RELEASE_ID &&
  topology.releaseId !== process.env.EXPECTED_RELEASE_ID
) {
  fail(`releaseId esperado: ${process.env.EXPECTED_RELEASE_ID}`);
}

const boundaryConfig = JSON.parse(
  readFileSync(join(root, "config/architecture-boundaries.json"), "utf8"),
) as { requiredDomainModules: string[] };
const domainNames = topology.domains.map((domain) => domain.name);
for (const required of boundaryConfig.requiredDomainModules) {
  if (!domainNames.includes(required)) fail(`falta el dominio ${required}`);
}
if (new Set(domainNames).size !== domainNames.length) {
  fail("existen dominios duplicados");
}

const unitIds = topology.units.map((unit) => unit.id);
if (new Set(unitIds).size !== unitIds.length) {
  fail("existen unidades duplicadas");
}
const actualEdgeUnits = topology.units
  .filter((unit) => unit.kind === "edge")
  .map((unit) => unit.id);
if (actualEdgeUnits.length < 1) fail("no existen unidades Edge");
const mobileUnits = topology.units.filter((unit) => unit.kind === "mobile");
const mobileIds = mobileUnits.map((unit) => unit.id).sort();
if (
  JSON.stringify(mobileIds) !== JSON.stringify([
    "mobile:android-security",
    "mobile:apple-security",
  ]) ||
  mobileUnits.some((unit) => !unit.deployableIndependently)
) {
  fail("las unidades móviles independientes no coinciden");
}

const eventRegistry = JSON.parse(
  readFileSync(join(root, "contracts/domain-events.json"), "utf8"),
) as { events: Record<string, unknown> };
const eventOwners = new Map<string, string[]>();
for (const domain of topology.domains) {
  if (!/^[a-z][a-z0-9-]{2,63}$/u.test(domain.accountableTeam)) {
    fail(`${domain.name} no tiene un equipo responsable válido`);
  }
  if (
    domain.releaseStrategy === "independent-edge" &&
    domain.deploymentUnits.some((id) => !id.startsWith("edge:"))
  ) {
    fail(`${domain.name} declara independencia sobre una unidad atómica`);
  }
  for (const id of domain.deploymentUnits) {
    if (!unitIds.includes(id)) fail(`${domain.name} referencia ${id} inexistente`);
  }
  for (const event of domain.ownedEvents) {
    eventOwners.set(event, [...(eventOwners.get(event) ?? []), domain.name]);
  }
}
for (const event of Object.keys(eventRegistry.events)) {
  const owners = eventOwners.get(event) ?? [];
  if (owners.length !== 1) {
    fail(`${event} debe tener exactamente un propietario y tiene ${owners.length}`);
  }
}
for (const event of eventOwners.keys()) {
  if (!(event in eventRegistry.events)) fail(`evento desconocido: ${event}`);
}
for (const edgeUnit of actualEdgeUnits) {
  const owners = topology.domains.filter((domain) =>
    domain.deploymentUnits.includes(edgeUnit)
  );
  if (owners.length !== 1) {
    fail(`${edgeUnit} debe tener exactamente un equipo responsable`);
  }
}

console.log(
  JSON.stringify({
    status: "passed",
    releaseId: topology.releaseId,
    domains: topology.domains.length,
    eventsWithSingleOwner: eventOwners.size,
    units: topology.units.length,
    independentUnits: topology.units.filter(
      (unit) => unit.deployableIndependently,
    ).length,
    mobileUnits: mobileUnits.length,
  }),
);
