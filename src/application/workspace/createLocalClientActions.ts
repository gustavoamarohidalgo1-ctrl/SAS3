import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type { Client, CurrentUser } from "../../domain/models";
import { authorize } from "../../modules/identity/domain/permissions";
import type { CobraClaroStore } from "../providers/CobraClaroContext";

type ClientActions = Pick<CobraClaroStore, "saveClient" | "archiveClient">;

export function createLocalClientActions({
  user,
  state,
  clients,
  updateState,
  createId,
}: {
  user: CurrentUser | null;
  state: CobraClaroSnapshot;
  clients: Client[];
  updateState: (
    transform: (current: CobraClaroSnapshot) => CobraClaroSnapshot,
  ) => void;
  createId: () => string;
}): ClientActions {
  return {
    async saveClient(client) {
      authorize(user, "client:manage");
      const normalizedTaxId = client.ruc.replace(/\s+/g, "");
      if (client.name.trim().length < 3) {
        throw new Error("El nombre debe contener al menos 3 caracteres.");
      }
      if (
        normalizedTaxId &&
        clients.some(
          (item) =>
            item.id !== client.id &&
            item.ruc.replace(/\s+/g, "") === normalizedTaxId,
        )
      ) {
        throw new Error("Ya existe un cliente con ese identificador fiscal.");
      }
      updateState((current) => {
        const previous = client.id
          ? clients.find((item) => item.id === client.id)
          : undefined;
        const next = {
          id: client.id ?? `cli-${createId()}`,
          name: client.name.trim(),
          ruc: normalizedTaxId,
          contact: client.contact.trim(),
          phone: client.phone.trim(),
          email: client.email?.trim(),
          doNotContact: client.doNotContact ?? false,
          creditLimit: client.creditLimit,
          creditCurrency: client.creditCurrency,
          salesperson: previous?.salesperson ?? "Sin asignar",
          risk: previous?.risk ?? "healthy",
        } satisfies Client;
        const currentClients = current.clients ?? clients;
        return {
          ...current,
          clients: currentClients.some((item) => item.id === next.id)
            ? currentClients.map((item) => item.id === next.id ? next : item)
            : [...currentClients, next],
        };
      });
    },
    async archiveClient(clientId) {
      authorize(user, "client:manage");
      if (state.invoices.some((invoice) => invoice.clientId === clientId)) {
        throw new Error(
          "No se puede archivar un cliente con facturas en el piloto local.",
        );
      }
      updateState((current) => ({
        ...current,
        clients: (current.clients ?? clients).filter(
          (client) => client.id !== clientId,
        ),
      }));
    },
  };
}
