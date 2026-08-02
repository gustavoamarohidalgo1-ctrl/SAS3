import { rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const projectRoot = resolve(process.cwd());
const outputDirectory = resolve(projectRoot, "dist");

if (
  basename(outputDirectory) !== "dist" ||
  dirname(outputDirectory) !== projectRoot
) {
  throw new Error("El directorio de build no es seguro.");
}

rmSync(outputDirectory, { recursive: true, force: true });
process.stdout.write(
  `${JSON.stringify({ status: "passed", removed: "dist" })}\n`,
);
