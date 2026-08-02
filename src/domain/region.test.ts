import { describe, expect, it } from "vitest";
import {
  createRegionalSettings,
  todayInTimeZone,
} from "./region";

describe("configuración regional", () => {
  it("calcula la fecha operativa con la zona horaria de la organización", () => {
    const instant = new Date("2026-07-28T05:30:00.000Z");
    expect(todayInTimeZone("America/Lima", instant)).toBe("2026-07-28");
    expect(todayInTimeZone("America/Mexico_City", instant)).toBe(
      "2026-07-27",
    );
  });

  it("rechaza moneda y residencia incompatibles con el país", () => {
    expect(() =>
      createRegionalSettings({
        countryCode: "MX",
        currency: "USD",
        timezone: "America/Mexico_City",
        dataRegion: "north-america",
        retentionDays: 2555,
      }),
    ).toThrow("moneda");
    expect(() =>
      createRegionalSettings({
        countryCode: "MX",
        currency: "MXN",
        timezone: "America/Mexico_City",
        dataRegion: "south-america-west",
        retentionDays: 2555,
      }),
    ).toThrow("residencia");
  });
});
