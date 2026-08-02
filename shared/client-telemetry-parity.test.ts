import { describe, expect, it, vi } from "vitest";
import {
  activationEventNames,
  type OperationalTelemetryGateway,
} from "../src/domain/contracts/OperationalTelemetryGateway";
import {
  capabilities as browserTelemetryCapabilities,
  installCapabilityTelemetry,
} from "../src/app/telemetry/installCapabilityTelemetry";
import { supportedMetrics as browserWebVitalNames } from "../src/app/telemetry/installWebVitalsTelemetry";
import {
  activationEvents as edgeActivationEvents,
  capabilities as edgeCapabilities,
  parseClientTelemetry,
  webVitalNames as edgeWebVitalNames,
} from "../supabase/functions/_shared/client-telemetry-contract";

// Este archivo fija la paridad entre las allowlists de telemetría del
// navegador (src/) y el contrato que valida la edge function
// ingest-client-telemetry (supabase/functions/_shared). Si alguien edita una
// sola copia, la edge function rechaza eventos válidos o acepta inválidos y
// la activación se rompe en silencio: este test debe fallar primero.
//
// La comparación es por conjunto (no por orden): el lado Deno usa `Set` y el
// navegador una lista `as const`, así que el orden no es observable en
// ninguno de los dos lados; lo que debe coincidir exactamente es la
// membresía.

const releaseId = "release-2031.4";
const operationId = "12345678-1234-4123-8123-123456789abc";

describe("paridad de telemetría navegador ↔ edge function", () => {
  it("comparte exactamente la misma allowlist de eventos de activación", () => {
    expect(new Set(activationEventNames)).toEqual(edgeActivationEvents);
  });

  it("comparte exactamente la misma allowlist de capabilities", () => {
    expect(browserTelemetryCapabilities).toEqual(edgeCapabilities);
  });

  it("comparte exactamente la misma allowlist de métricas Web Vitals", () => {
    expect(browserWebVitalNames).toEqual(edgeWebVitalNames);
  });

  it("la edge function acepta cada evento de activación del navegador", () => {
    for (const event of activationEventNames) {
      expect(() =>
        parseClientTelemetry({
          type: "activation",
          releaseId,
          capability: "portfolio",
          event,
          operationId,
        })
      ).not.toThrow();
    }
    // Un evento fuera de la allowlist se rechaza en el borde.
    expect(() =>
      parseClientTelemetry({
        type: "activation",
        releaseId,
        capability: "portfolio",
        event: "invoice.paid",
        operationId,
      })
    ).toThrow(TypeError);
  });

  it("la edge function acepta cada capability y métrica del navegador", () => {
    for (const capability of browserTelemetryCapabilities) {
      expect(() =>
        parseClientTelemetry({ capability, releaseId })
      ).not.toThrow();
    }
    for (const name of browserWebVitalNames) {
      expect(() =>
        parseClientTelemetry({
          type: "web-vital",
          releaseId,
          name,
          value: 42,
          rating: "good",
          navigationType: "navigate",
          capability: "dashboard",
        })
      ).not.toThrow();
    }
  });

  it("los eventos que el navegador reenvía pasan la validación del borde", () => {
    const recordCapabilityError = vi.fn().mockResolvedValue(undefined);
    const recordOperationFailure = vi.fn().mockResolvedValue(undefined);
    const recordActivationEvent = vi.fn().mockResolvedValue(undefined);
    const gateway = {
      recordCapabilityError,
      recordOperationFailure,
      recordActivationEvent,
    } satisfies OperationalTelemetryGateway;
    const target = new EventTarget();
    const uninstall = installCapabilityTelemetry(gateway, target);

    target.dispatchEvent(new CustomEvent("cobraclaro:capability-error", {
      detail: { capability: "portfolio" },
    }));
    target.dispatchEvent(new CustomEvent("cobraclaro:operation-failure", {
      detail: {
        capability: "commercial",
        code: "PROVIDER_UNAVAILABLE",
        operationId,
        retriable: true,
      },
    }));
    for (const event of activationEventNames) {
      target.dispatchEvent(new CustomEvent("cobraclaro:activation", {
        detail: { capability: "clients", event, operationId },
      }));
    }
    uninstall();

    // Cada payload que el navegador envía a ingest-client-telemetry (más el
    // releaseId que agrega el gateway) debe ser aceptado por el contrato.
    for (const [capability] of recordCapabilityError.mock.calls) {
      expect(() =>
        parseClientTelemetry({ capability, releaseId })
      ).not.toThrow();
    }
    for (const [payload] of recordOperationFailure.mock.calls) {
      expect(() =>
        parseClientTelemetry({ type: "operation-error", releaseId, ...payload })
      ).not.toThrow();
    }
    expect(recordActivationEvent).toHaveBeenCalledTimes(
      activationEventNames.length,
    );
    for (const [payload] of recordActivationEvent.mock.calls) {
      expect(() =>
        parseClientTelemetry({ type: "activation", releaseId, ...payload })
      ).not.toThrow();
    }
  });
});
