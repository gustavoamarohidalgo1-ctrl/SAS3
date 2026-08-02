// Catálogo fuente de i18n (español). El tipo `CatalogKey` se deriva de este
// objeto, así que este archivo es la lista autoritativa de claves; los demás
// locales deben cubrirlas todas (ver `en.ts` y `I18nContext.tsx`).

export const es = {
  "activationFunnel.ariaLabel": "Activación del piloto",
  "activationFunnel.eyebrow": "ACTIVACIÓN DEL PILOTO",
  "activationFunnel.title": "Primeras acciones de valor, últimos 30 días",
  "activationFunnel.loadError":
    "No se pudo cargar el embudo de activación.",
  "activationFunnel.emptyState":
    "Aún no hay eventos de activación registrados en los últimos 30 días. Aparecerán cuando el piloto importe cartera, cree clientes, registre pagos o promesas.",
  "activationFunnel.dayColumn": "Día",
  "activationFunnel.eventColumn": "Evento",
  "activationFunnel.totalColumn": "Total",
  "activationFunnel.event.csv_import.completed":
    "Importaciones CSV completadas",
  "activationFunnel.event.payment.registered": "Pagos registrados",
  "activationFunnel.event.promise.registered": "Promesas registradas",
  "activationFunnel.event.client.created": "Clientes creados",
} as const;

export type CatalogKey = keyof typeof es;
