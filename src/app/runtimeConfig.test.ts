import { describe, expect, it } from "vitest";
import { assertDemoDeploymentAllowed } from "./runtimeConfig";

describe("demo deployment safety", () => {
  it("rechaza un demo publicado accidentalmente en un dominio remoto", () => {
    expect(() =>
      assertDemoDeploymentAllowed({
        mode: "demo",
        productionBuild: true,
        hostname: "app.example.test",
        explicitlyAllowed: false,
      }),
    ).toThrow("VITE_ALLOW_DEPLOYED_DEMO=true");
  });

  it("permite desarrollo local, producción autoritativa y demos explícitos", () => {
    for (const configuration of [
      {
        mode: "demo" as const,
        productionBuild: false,
        hostname: "app.example.test",
        explicitlyAllowed: false,
      },
      {
        mode: "demo" as const,
        productionBuild: true,
        hostname: "localhost",
        explicitlyAllowed: false,
      },
      {
        mode: "production" as const,
        productionBuild: true,
        hostname: "app.example.test",
        explicitlyAllowed: false,
      },
      {
        mode: "demo" as const,
        productionBuild: true,
        hostname: "demo.example.test",
        explicitlyAllowed: true,
      },
    ]) {
      expect(() => assertDemoDeploymentAllowed(configuration)).not.toThrow();
    }
  });
});
