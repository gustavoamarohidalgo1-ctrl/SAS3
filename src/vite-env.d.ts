/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_MODE?: "demo" | "production";
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Compatibilidad temporal con proyectos Supabase anteriores. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_DATA_REGION?: string;
  readonly VITE_RELEASE_ID?: string;
  readonly VITE_PUBLIC_APP_URL?: string;
  readonly VITE_PILOT_CAPABILITIES?: string;
  readonly VITE_ALLOW_DEPLOYED_DEMO?: "true" | "false";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
