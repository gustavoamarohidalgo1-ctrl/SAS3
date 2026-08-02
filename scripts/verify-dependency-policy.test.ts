import { describe, expect, it } from "vitest";
import { verifyDependencyPolicy } from "./verify-dependency-policy";

const policy = {
  schemaVersion: 1,
  allowedRuntimeLicenses: ["MIT"],
  requiredHashAlgorithm: "SHA-512",
  maximumRuntimeComponents: 10,
};
const component = {
  name: "runtime-lib",
  version: "1.0.0",
  purl: "pkg:npm/runtime-lib@1.0.0",
  hashes: [{ alg: "SHA-512", content: "a".repeat(128) }],
  licenses: [{ license: { id: "MIT" } }],
};
const notices = [
  "runtime-lib@1.0.0",
  "SPDX: MIT",
  "PURL: pkg:npm/runtime-lib@1.0.0",
].join("\n");

describe("política de dependencias runtime", () => {
  it("acepta componentes identificados, hasheados y atribuidos", () => {
    expect(
      verifyDependencyPolicy([component], notices, policy),
    ).toEqual({ components: 1, licenses: ["MIT"] });
  });

  it("rechaza una licencia no aprobada", () => {
    expect(() =>
      verifyDependencyPolicy(
        [{ ...component, licenses: [{ license: { id: "AGPL-3.0-only" } }] }],
        notices,
        policy,
      ),
    ).toThrow("runtime-lib usa AGPL-3.0-only");
  });

  it("rechaza componentes sin hash o aviso legal", () => {
    expect(() =>
      verifyDependencyPolicy([{ ...component, hashes: [] }], notices, policy),
    ).toThrow("hash ausente");
    expect(() =>
      verifyDependencyPolicy([component], "", policy),
    ).toThrow("aviso incompleto");
  });
});
