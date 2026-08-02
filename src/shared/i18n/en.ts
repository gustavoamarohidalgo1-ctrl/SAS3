import type { CatalogKey } from "./es";

// `Record<CatalogKey, string>` hace que `tsc` falle si falta o sobra una
// clave respecto al catálogo fuente `es`: ningún locale puede quedar
// incompleto ni con claves huérfanas.
export const en: Record<CatalogKey, string> = {
  "activationFunnel.ariaLabel": "Pilot activation",
  "activationFunnel.eyebrow": "PILOT ACTIVATION",
  "activationFunnel.title": "First value actions, last 30 days",
  "activationFunnel.loadError": "The activation funnel could not be loaded.",
  "activationFunnel.emptyState":
    "No activation events recorded in the last 30 days yet. They will appear once the pilot imports its portfolio, creates clients, or registers payments or promises.",
  "activationFunnel.dayColumn": "Day",
  "activationFunnel.eventColumn": "Event",
  "activationFunnel.totalColumn": "Total",
  "activationFunnel.event.csv_import.completed": "CSV imports completed",
  "activationFunnel.event.payment.registered": "Payments registered",
  "activationFunnel.event.promise.registered": "Promises registered",
  "activationFunnel.event.client.created": "Clients created",
};
