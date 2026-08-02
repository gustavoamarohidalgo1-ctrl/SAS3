import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const sourceRoot = join(process.cwd(), "src");

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return /\.(ts|tsx)$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

async function loadEnvironment() {
  vi.resetModules();
  return (await import("./env")).buildEnvironment;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("buildEnvironment", () => {
  it("prefiere la llave publicable y conserva el anon key como respaldo", async () => {
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_1");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-1");
    expect((await loadEnvironment()).supabasePublishableKey).toBe(
      "sb_publishable_1",
    );

    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", undefined);
    const fallback = await loadEnvironment();
    expect(fallback.supabasePublishableKey).toBe("anon-1");
  });

  it("interpreta el permiso de demo publicado solo con el valor exacto", async () => {
    vi.stubEnv("VITE_ALLOW_DEPLOYED_DEMO", "true");
    expect((await loadEnvironment()).allowDeployedDemo).toBe(true);

    vi.stubEnv("VITE_ALLOW_DEPLOYED_DEMO", "yes");
    expect((await loadEnvironment()).allowDeployedDemo).toBe(false);
  });

  it("centraliza toda lectura de import.meta.env del código fuente", () => {
    const offenders = filesUnder(sourceRoot).filter((file) => {
      if (file.endsWith(join("config", "env.ts"))) return false;
      return readFileSync(file, "utf8").includes("import.meta.env");
    });
    expect(
      offenders.map((file) => relative(sourceRoot, file)),
      "toda lectura de import.meta.env debe pasar por src/config/env.ts",
    ).toEqual([]);
  });
});
