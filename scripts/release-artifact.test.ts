import {
  appendFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateReleaseManifest } from "./generate-release-manifest";
import { verifyReleaseArtifact } from "./verify-release-artifact";

let fixture: string | undefined;

function createFixture() {
  fixture = mkdtempSync(join(tmpdir(), "cobraclaro-release-test."));
  mkdirSync(join(fixture, ".vite"), { recursive: true });
  mkdirSync(join(fixture, "assets"), { recursive: true });
  mkdirSync(join(fixture, "developers"), { recursive: true });
  mkdirSync(join(fixture, "sdk"), { recursive: true });
  const viteManifest: Record<
    string,
    { file: string; isDynamicEntry: boolean }
  > = {};
  for (let index = 0; index < 12; index += 1) {
    const file = `assets/capability-${index}.js`;
    writeFileSync(join(fixture, file), `export default ${index};`);
    viteManifest[`src/capability-${index}.tsx`] = {
      file,
      isDynamicEntry: true,
    };
  }
  writeFileSync(
    join(fixture, ".vite/manifest.json"),
    JSON.stringify(viteManifest),
  );
  writeFileSync(join(fixture, "index.html"), "<main></main>");
  writeFileSync(join(fixture, "sw.js"), "self.skipWaiting();");
  writeFileSync(join(fixture, "sw-cache-policy.js"), "export {};");
  writeFileSync(join(fixture, "manifest.webmanifest"), "{}");
  writeFileSync(join(fixture, "cobraclaro.cdx.json"), "{}");
  writeFileSync(join(fixture, "THIRD_PARTY_NOTICES.txt"), "Notices");
  writeFileSync(join(fixture, "developers/index.html"), "<main>API</main>");
  writeFileSync(join(fixture, "developers/openapi.json"), "{}");
  writeFileSync(join(fixture, "developers/command-openapi.json"), "{}");
  writeFileSync(join(fixture, "deployment-topology.json"), "{}");
  writeFileSync(join(fixture, "infrastructure-contract.json"), "{}");
  writeFileSync(join(fixture, "provider-credential-contract.json"), "{}");
  writeFileSync(join(fixture, "dr-recovery-contract.json"), "{}");
  writeFileSync(join(fixture, "schema-snapshot.sql"), "-- generated");
  writeFileSync(join(fixture, "sdk/cobraclaro-client.js"), "export {};");
  writeFileSync(join(fixture, "sdk/cobraclaro-client.js.map"), "{}");
  writeFileSync(join(fixture, "sdk/cobraclaro-conformance.js"), "export {};");
  writeFileSync(join(fixture, "sdk/cobraclaro-conformance.js.map"), "{}");
  writeFileSync(join(fixture, "sdk/client.d.ts"), "export {};");
  writeFileSync(join(fixture, "sdk/conformance.d.ts"), "export {};");
  writeFileSync(
    join(fixture, "sdk/encrypted-offline-store.d.ts"),
    "export {};",
  );
  writeFileSync(join(fixture, "sdk/index.d.ts"), "export {};");
  writeFileSync(join(fixture, "sdk/mobile-session.d.ts"), "export {};");
  writeFileSync(join(fixture, "sdk/offline-queue.d.ts"), "export {};");
  writeFileSync(join(fixture, "sdk/package.json"), "{}");
  writeFileSync(join(fixture, "sdk/README.md"), "SDK");
  generateReleaseManifest(fixture, "release-test");
  return fixture;
}

afterEach(() => {
  if (fixture) rmSync(fixture, { recursive: true, force: true });
  fixture = undefined;
});

describe("artefacto de release", () => {
  it("verifica inventario, hashes, caché y chunks como una unidad", () => {
    const dist = createFixture();

    expect(verifyReleaseArtifact(dist, "release-test")).toMatchObject({
      releaseId: "release-test",
      artifacts: 39,
      dynamicEntries: 12,
    });
  });

  it("rechaza un chunk alterado después de generar el manifiesto", () => {
    const dist = createFixture();
    writeFileSync(
      join(dist, "assets/capability-3.js"),
      "export default 'tampered';",
    );

    expect(() => verifyReleaseArtifact(dist)).toThrow(
      /tamaño incorrecto|SHA-256 incorrecto/,
    );
  });

  it("rechaza un manifiesto alterado respecto a la evidencia CI", () => {
    const dist = createFixture();
    appendFileSync(join(dist, "release-manifest.json"), " ");

    expect(() => verifyReleaseArtifact(dist)).toThrow(
      "SHA-256 del manifiesto incorrecto",
    );
  });
});
