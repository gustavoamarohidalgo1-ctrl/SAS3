import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateDeveloperPortal } from "./generate-developer-portal";
import { verifyDeveloperPortal } from "./verify-developer-portal";

let fixture: string | undefined;
const openApi = join(process.cwd(), "docs/openapi/read-api-v1.yaml");

function portalFixture() {
  fixture = mkdtempSync(join(tmpdir(), "cobraclaro-developer-portal."));
  generateDeveloperPortal(openApi, fixture);
  return fixture;
}

afterEach(() => {
  if (fixture) rmSync(fixture, { recursive: true, force: true });
  fixture = undefined;
});

describe("developer portal artifact", () => {
  it("publica los cuatro recursos desde el OpenAPI exacto", () => {
    expect(verifyDeveloperPortal(openApi, portalFixture())).toMatchObject({
      paths: 4,
      externalScripts: 0,
    });
  });

  it("rechaza deriva del contrato publicado", () => {
    const portal = portalFixture();
    const publishedPath = join(portal, "openapi.json");
    const published = JSON.parse(readFileSync(publishedPath, "utf8")) as {
      info: { version: string };
    };
    published.info.version = "9.0.0";
    writeFileSync(publishedPath, JSON.stringify(published));

    expect(() => verifyDeveloperPortal(openApi, portal)).toThrow(
      "openapi.json no coincide exactamente",
    );
  });

  it("rechaza scripts aunque el contrato permanezca intacto", () => {
    const portal = portalFixture();
    const htmlPath = join(portal, "index.html");
    writeFileSync(
      htmlPath,
      `${readFileSync(htmlPath, "utf8")}<script>alert(1)</script>`,
    );

    expect(() => verifyDeveloperPortal(openApi, portal)).toThrow(
      "contenido inseguro",
    );
  });
});
