// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { PilotOnboardingPanel } from "./PilotOnboardingPanel";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("PilotOnboardingPanel", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  it("persiste confirmaciones sin presentarlas como evidencia técnica", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <PilotOnboardingPanel runtime="local" region="south-america-west" />,
    );
    await user.click(screen.getAllByRole("checkbox")[0]);
    expect(screen.getByLabelText(/17% completado/u)).toBeTruthy();
    unmount();

    render(
      <PilotOnboardingPanel runtime="local" region="south-america-west" />,
    );
    expect(
      (screen.getAllByRole("checkbox")[0] as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByText(/constituye evidencia productiva/u))
      .toBeTruthy();
  });

  it("muestra diagnóstico acotado sin credenciales", () => {
    render(
      <PilotOnboardingPanel
        releaseId="release-safe"
        runtime="supabase"
        region="south-america-west"
      />,
    );
    expect(screen.getByText("release-safe")).toBeTruthy();
    expect(screen.queryByText(/token|password|apikey/iu)).toBeNull();
  });
});
