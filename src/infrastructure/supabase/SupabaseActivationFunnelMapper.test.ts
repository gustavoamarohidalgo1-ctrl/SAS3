import { describe, expect, it } from "vitest";
import { mapActivationFunnel } from "./SupabaseActivationFunnelMapper";

describe("mapActivationFunnel", () => {
  it("mapea filas agregadas válidas", () => {
    expect(
      mapActivationFunnel([
        { day: "2026-07-30", event_name: "payment.registered", event_count: 3 },
        { day: "2026-07-31", event_name: "client.created", event_count: 1 },
      ]),
    ).toEqual({
      entries: [
        { day: "2026-07-30", event: "payment.registered", count: 3 },
        { day: "2026-07-31", event: "client.created", count: 1 },
      ],
    });
  });

  it("descarta filas fuera de la allowlist o malformadas", () => {
    expect(
      mapActivationFunnel([
        { day: "2026-07-30", event_name: "invoice.cancelled", event_count: 9 },
        { day: "2026-07-30", event_name: "client.created", event_count: -1 },
        { day: "2026-07-30", event_name: "client.created", event_count: 1.5 },
        { event_name: "client.created", event_count: 2 },
        null,
        "fila",
      ]),
    ).toEqual({ entries: [] });
  });

  it("devuelve un embudo vacío cuando la respuesta no es una lista", () => {
    expect(mapActivationFunnel(null)).toEqual({ entries: [] });
    expect(mapActivationFunnel({ day: "2026-07-30" })).toEqual({
      entries: [],
    });
  });
});
