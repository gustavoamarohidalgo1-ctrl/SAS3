import type { CobraClaroSnapshot } from "./CobraClaroRepository";

/**
 * Puerto asíncrono para la fuente autoritativa de producción.
 * La aplicación depende de este contrato, no directamente de Supabase.
 */
export interface CobraClaroGateway {
  loadSnapshot(): Promise<CobraClaroSnapshot>;
}
