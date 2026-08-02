import { describe, expect, it } from "vitest";
import { buildDeploymentTopology } from "./deployment-topology";

describe("deployment topology", () => {
  it("es determinista y cubre cada Edge Function", () => {
    const first = buildDeploymentTopology("release-test");
    const second = buildDeploymentTopology("release-test");
    expect(first).toEqual(second);
    expect(first.units.filter((unit) => unit.kind === "edge")).toHaveLength(20);
    expect(first.units.find((unit) => unit.id === "web")).toMatchObject({
      deployableIndependently: false,
    });
    expect(
      first.units.find((unit) => unit.id === "mobile:apple-security"),
    ).toMatchObject({
      kind: "mobile",
      deployableIndependently: true,
    });
    expect(
      first.units.find((unit) => unit.id === "edge:process-messages"),
    ).toMatchObject({ deployableIndependently: true });
  });

  it("incluye evidencia SHA-256 para cada inventario", () => {
    const topology = buildDeploymentTopology("release-test");
    expect(topology.units.flatMap((unit) => unit.sources)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sha256: expect.stringMatching(/^[0-9a-f]{64}$/u) }),
      ]),
    );
  });
});
