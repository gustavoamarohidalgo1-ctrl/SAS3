import { createHash } from "node:crypto";
import {
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const manifestName = "release-manifest.json";
const manifestDigestName = "release-manifest.sha256";

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function digest(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function generateReleaseManifest(dist: string, releaseId: string) {
  if (!/^[a-z0-9][a-z0-9._-]{2,79}$/iu.test(releaseId)) {
    throw new TypeError("VITE_RELEASE_ID no es válido.");
  }
  const files = filesUnder(dist)
    .filter(
      (path) =>
        ![manifestName, manifestDigestName].includes(relative(dist, path)),
    )
    .map((path) => {
      const artifactPath = relative(dist, path).split(sep).join("/");
      return {
        path: artifactPath,
        bytes: statSync(path).size,
        sha256: digest(path),
        cachePolicy: artifactPath.startsWith("assets/")
          ? "immutable"
          : "revalidate",
      };
    })
    .sort((left, right) => left.path.localeCompare(right.path));

  const manifestPath = join(dist, manifestName);
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ schemaVersion: 1, releaseId, files }, null, 2)}\n`,
  );
  const manifestSha256 = digest(manifestPath);
  writeFileSync(
    join(dist, manifestDigestName),
    `${manifestSha256}  ${manifestName}\n`,
  );
  return { releaseId, artifacts: files.length, manifestSha256 };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  const result = generateReleaseManifest(
    join(process.cwd(), "dist"),
    process.env.VITE_RELEASE_ID ?? "development",
  );
  console.log(JSON.stringify({ status: "generated", ...result }));
}
