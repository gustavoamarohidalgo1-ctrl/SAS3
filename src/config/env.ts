// Punto único de lectura de las variables VITE_* del build. El resto del
// código fuente no toca import.meta.env: importa de aquí valores ya tipados.
// Los getters leen perezosamente para conservar la semántica anterior (cada
// acceso ve el valor vigente, igual que leer import.meta.env directamente).
// La validación fail-closed no se duplica aquí: sigue en app/runtimeConfig.ts
// (demo publicado sin permiso explícito) y en
// infrastructure/runtime/createCobraClaroRuntime.ts (producción sin backend,
// sin región física o sin release inmutable), que consumen estos valores.

export const buildEnvironment = {
  get development() {
    return import.meta.env.DEV;
  },
  get production() {
    return import.meta.env.PROD;
  },
  get applicationMode() {
    return import.meta.env.VITE_APP_MODE;
  },
  get releaseId() {
    return import.meta.env.VITE_RELEASE_ID;
  },
  get dataRegion() {
    return import.meta.env.VITE_DATA_REGION;
  },
  get supabaseUrl() {
    return import.meta.env.VITE_SUPABASE_URL;
  },
  get supabasePublishableKey() {
    return (
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
      import.meta.env.VITE_SUPABASE_ANON_KEY
    );
  },
  get publicAppUrl() {
    return import.meta.env.VITE_PUBLIC_APP_URL;
  },
  get pilotCapabilities() {
    return import.meta.env.VITE_PILOT_CAPABILITIES;
  },
  get allowDeployedDemo() {
    return import.meta.env.VITE_ALLOW_DEPLOYED_DEMO === "true";
  },
} as const;
