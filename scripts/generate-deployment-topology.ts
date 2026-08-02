import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildDeploymentTopology } from "./deployment-topology";

const topology = buildDeploymentTopology(
  process.env.VITE_RELEASE_ID ?? "development",
);
writeFileSync(
  join(process.cwd(), "dist/deployment-topology.json"),
  `${JSON.stringify(topology, null, 2)}\n`,
);
console.log(
  JSON.stringify({
    status: "generated",
    domains: topology.domains.length,
    units: topology.units.length,
    independentUnits: topology.units.filter(
      (unit) => unit.deployableIndependently,
    ).length,
  }),
);
