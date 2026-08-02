import { describe, expect, it, vi } from "vitest";
import { reportStartupFailure } from "./startupDiagnostics";

describe("diagnóstico sanitizado del arranque", () => {
  it("registra solo metadata pública y un código conocido", () => {
    const reporter = { error: vi.fn() };
    const cause = Object.assign(new Error("secret backend details"), {
      code: "data_region_missing",
    });
    const diagnostic = reportStartupFailure(
      cause,
      {
        releaseId: "release-2031.4",
        applicationMode: "production",
        dataRegion: "unconfigured",
      },
      reporter,
    );

    expect(diagnostic.code).toBe("data_region_missing");
    const serialized = reporter.error.mock.calls[0][0] as string;
    expect(serialized).not.toContain("secret backend details");
    expect(serialized).toContain('"event":"application.startup_failed"');
  });

  it("no expone errores desconocidos", () => {
    const reporter = { error: vi.fn() };
    expect(
      reportStartupFailure(
        new Error("customer@example.test"),
        {
          releaseId: "release-1",
          applicationMode: "production",
          dataRegion: "south-america-west",
        },
        reporter,
      ).code,
    ).toBe("application_initialization_failed");
    expect(reporter.error.mock.calls[0][0]).not.toContain(
      "customer@example.test",
    );
  });
});
