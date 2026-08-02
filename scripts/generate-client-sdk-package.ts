import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const source = JSON.parse(
  readFileSync(join(root, "sdk/package.json"), "utf8"),
) as Record<string, unknown>;
writeFileSync(
  join(root, "dist/sdk/package.json"),
  `${JSON.stringify(source, null, 2)}\n`,
);
copyFileSync(
  join(root, "docs/CLIENT_SDK.md"),
  join(root, "dist/sdk/README.md"),
);
console.log(
  JSON.stringify({
    status: "generated",
    package: source.name,
    version: source.version,
  }),
);
