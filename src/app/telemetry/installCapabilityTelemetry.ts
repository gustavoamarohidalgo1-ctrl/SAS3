import {
  activationEventNames,
  type ActivationEventName,
  type OperationalTelemetryGateway,
} from "../../domain/contracts/OperationalTelemetryGateway";
import type { ViewName } from "../view";

export const capabilities = new Set<ViewName>([
  "dashboard",
  "portfolio",
  "clients",
  "commercial",
  "messages",
  "operations",
  "portal",
  "automation",
  "analytics",
  "vision",
  "settings",
]);

const activationEvents = new Set<string>(activationEventNames);

function isActivationEvent(value: unknown): value is ActivationEventName {
  return typeof value === "string" && activationEvents.has(value);
}

function isCapability(value: unknown): value is ViewName {
  return typeof value === "string" && capabilities.has(value as ViewName);
}

export function installCapabilityTelemetry(
  gateway: OperationalTelemetryGateway,
  target: EventTarget = window,
) {
  const capabilityListener = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    const capability = (event.detail as { capability?: unknown } | null)
      ?.capability;
    if (!isCapability(capability)) return;
    void gateway.recordCapabilityError(capability).catch(() => {
      // La observabilidad es best effort y nunca bloquea la operación.
    });
  };
  const operationListener = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    const detail = event.detail as {
      capability?: unknown;
      code?: unknown;
      operationId?: unknown;
      retriable?: unknown;
    } | null;
    if (
      !detail ||
      !isCapability(detail.capability) ||
      typeof detail.code !== "string" ||
      !/^[A-Z][A-Z0-9_]{2,63}$/u.test(detail.code) ||
      typeof detail.operationId !== "string" ||
      !/^[a-f0-9-]{36}$/iu.test(detail.operationId) ||
      typeof detail.retriable !== "boolean"
    ) return;
    void gateway.recordOperationFailure?.({
      capability: detail.capability,
      code: detail.code,
      operationId: detail.operationId,
      retriable: detail.retriable,
    }).catch(() => {
      // La observabilidad es best effort y nunca bloquea la operación.
    });
  };

  const activationListener = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    const detail = event.detail as {
      capability?: unknown;
      event?: unknown;
      operationId?: unknown;
    } | null;
    if (
      !detail ||
      !isCapability(detail.capability) ||
      !isActivationEvent(detail.event) ||
      typeof detail.operationId !== "string" ||
      !/^[a-f0-9-]{36}$/iu.test(detail.operationId)
    ) return;
    void gateway.recordActivationEvent?.({
      capability: detail.capability,
      event: detail.event,
      operationId: detail.operationId,
    }).catch(() => {
      // La observabilidad es best effort y nunca bloquea la operación.
    });
  };

  target.addEventListener("cobraclaro:capability-error", capabilityListener);
  target.addEventListener("cobraclaro:operation-failure", operationListener);
  target.addEventListener("cobraclaro:activation", activationListener);
  return () => {
    target.removeEventListener(
      "cobraclaro:capability-error",
      capabilityListener,
    );
    target.removeEventListener(
      "cobraclaro:operation-failure",
      operationListener,
    );
    target.removeEventListener(
      "cobraclaro:activation",
      activationListener,
    );
  };
}
