import { describe, expect, it, vi } from "vitest";
import type { OperationalTelemetryGateway } from "../../domain/contracts/OperationalTelemetryGateway";
import { installCapabilityTelemetry } from "./installCapabilityTelemetry";

describe("installCapabilityTelemetry", () => {
  it("envía solo una capacidad reconocida y descarta PII adicional", () => {
    const recordCapabilityError = vi.fn().mockResolvedValue(undefined);
    const gateway = {
      recordCapabilityError,
    } satisfies OperationalTelemetryGateway;
    const target = new EventTarget();
    const uninstall = installCapabilityTelemetry(gateway, target);

    target.dispatchEvent(
      new CustomEvent("cobraclaro:capability-error", {
        detail: {
          capability: "portfolio",
          organizationId: "org-private",
          error: "customer@example.test",
        },
      }),
    );
    target.dispatchEvent(
      new CustomEvent("cobraclaro:capability-error", {
        detail: { capability: "unknown" },
      }),
    );

    expect(recordCapabilityError).toHaveBeenCalledTimes(1);
    expect(recordCapabilityError).toHaveBeenCalledWith("portfolio");
    uninstall();
  });

  it("envía fallos operativos estructurados y rechaza referencias inválidas", () => {
    const recordOperationFailure = vi.fn().mockResolvedValue(undefined);
    const gateway = {
      recordCapabilityError: vi.fn().mockResolvedValue(undefined),
      recordOperationFailure,
    } satisfies OperationalTelemetryGateway;
    const target = new EventTarget();
    installCapabilityTelemetry(gateway, target);

    target.dispatchEvent(new CustomEvent("cobraclaro:operation-failure", {
      detail: {
        capability: "commercial",
        code: "PROVIDER_UNAVAILABLE",
        operationId: "12345678-1234-4123-8123-123456789abc",
        retriable: true,
        email: "never-forward@example.test",
      },
    }));
    target.dispatchEvent(new CustomEvent("cobraclaro:operation-failure", {
      detail: {
        capability: "portfolio",
        code: "INVALID",
        operationId: "not-a-uuid",
        retriable: false,
      },
    }));

    expect(recordOperationFailure).toHaveBeenCalledTimes(1);
    expect(recordOperationFailure).toHaveBeenCalledWith({
      capability: "commercial",
      code: "PROVIDER_UNAVAILABLE",
      operationId: "12345678-1234-4123-8123-123456789abc",
      retriable: true,
    });
  });

  it("envía activaciones del embudo y descarta eventos fuera de la allowlist", () => {
    const recordActivationEvent = vi.fn().mockResolvedValue(undefined);
    const gateway = {
      recordCapabilityError: vi.fn().mockResolvedValue(undefined),
      recordActivationEvent,
    } satisfies OperationalTelemetryGateway;
    const target = new EventTarget();
    installCapabilityTelemetry(gateway, target);

    target.dispatchEvent(new CustomEvent("cobraclaro:activation", {
      detail: {
        capability: "portfolio",
        event: "csv_import.completed",
        operationId: "12345678-1234-4123-8123-123456789abc",
        amount: 1500,
        taxId: "20111111111",
      },
    }));
    target.dispatchEvent(new CustomEvent("cobraclaro:activation", {
      detail: {
        capability: "portfolio",
        event: "invoice.paid",
        operationId: "12345678-1234-4123-8123-123456789abc",
      },
    }));
    target.dispatchEvent(new CustomEvent("cobraclaro:activation", {
      detail: {
        capability: "clients",
        event: "client.created",
        operationId: "not-a-uuid",
      },
    }));

    expect(recordActivationEvent).toHaveBeenCalledTimes(1);
    expect(recordActivationEvent).toHaveBeenCalledWith({
      capability: "portfolio",
      event: "csv_import.completed",
      operationId: "12345678-1234-4123-8123-123456789abc",
    });
  });
});
