import type { ActivationEventName } from "../../domain/contracts/OperationalTelemetryGateway";
import type {
  CollectionCommandGateway,
  InvoiceCommandGateway,
  PaymentCommandGateway,
} from "../../domain/contracts/WorkspaceGateway";

const activationCapabilities: Record<ActivationEventName, string> = {
  "csv_import.completed": "portfolio",
  "payment.registered": "portfolio",
  "promise.registered": "portfolio",
  "client.created": "clients",
};

export function emitActivation(
  event: ActivationEventName,
  operationId: string,
  target?: EventTarget,
) {
  const eventTarget =
    target ?? (typeof window === "undefined" ? null : window);
  if (!eventTarget) return;
  eventTarget.dispatchEvent(
    new CustomEvent("cobraclaro:activation", {
      detail: {
        capability: activationCapabilities[event],
        event,
        operationId,
      },
    }),
  );
}

type PilotCommandGateway =
  & Pick<InvoiceCommandGateway, "importInvoices" | "enqueuePortfolioImport">
  & Pick<PaymentCommandGateway, "registerPayment">
  & Pick<CollectionCommandGateway, "registerPromise">;

export function withCommandActivationTelemetry<
  Gateway extends PilotCommandGateway,
>(gateway: Gateway): Gateway {
  const emitAfter = (event: ActivationEventName, commandId: string) => {
    // La telemetría es best effort y nunca bloquea la acción de negocio.
    try {
      emitActivation(event, commandId);
    } catch {
      // Un fallo del bridge de telemetría nunca rompe la acción.
    }
  };
  return {
    ...gateway,
    async registerPayment(command) {
      const result = await gateway.registerPayment(command);
      emitAfter("payment.registered", command.commandId);
      return result;
    },
    async registerPromise(command) {
      const result = await gateway.registerPromise(command);
      emitAfter("promise.registered", command.commandId);
      return result;
    },
    async importInvoices(command) {
      const result = await gateway.importInvoices(command);
      emitAfter("csv_import.completed", command.commandId);
      return result;
    },
    async enqueuePortfolioImport(command) {
      const result = await gateway.enqueuePortfolioImport(command);
      emitAfter("csv_import.completed", command.commandId);
      return result;
    },
  } as Gateway;
}
