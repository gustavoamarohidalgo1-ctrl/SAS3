import type { ApiClientScope } from "../../domain/contracts/ApiClientGateway";

export const apiClientScopeLabels: Record<ApiClientScope, string> = {
  "portfolio:read": "Resumen de cartera",
  "client-risks:read": "Riesgo de clientes",
  "invoices:read": "Facturas",
  "clients:read": "Clientes",
};
