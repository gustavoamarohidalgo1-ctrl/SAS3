import { resolve } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const sdkRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: true,
    lib: {
      entry: {
        client: resolve(sdkRoot, "index.ts"),
        conformance: resolve(sdkRoot, "conformance.ts"),
      },
      formats: ["es"],
      fileName: (_format, entryName) =>
        entryName === "client"
          ? "cobraclaro-client.js"
          : "cobraclaro-conformance.js",
    },
    minify: "esbuild",
    outDir: resolve(sdkRoot, "../dist/sdk"),
    sourcemap: true,
  },
});
