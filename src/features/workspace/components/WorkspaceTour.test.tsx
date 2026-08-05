// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceTour } from "./WorkspaceTour";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null, key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); }, setItem: (key, value) => { values.set(key, value); } };
}
beforeEach(() => Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage() }));
afterEach(cleanup);

describe("WorkspaceTour", () => {
  it("completa un recorrido contextual para cobranza", async () => {
    const user = userEvent.setup(); render(<WorkspaceTour role="collector" />);
    window.dispatchEvent(new CustomEvent("cobraclaro:start-tour"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    for (let index = 0; index < 3; index += 1) await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByRole("heading", { name: "Cierra seguimientos" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Finalizar" }));
    expect(window.localStorage.getItem("cobraclaro:tour-completed")).toBe("collector");
  });
});
