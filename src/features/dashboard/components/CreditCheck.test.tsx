// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreditCheck } from "./CreditCheck";

afterEach(cleanup);

describe("CreditCheck", () => {
  it("guides a new workspace instead of failing without clients", () => {
    render(
      <CreditCheck
        clients={[]}
        invoices={[]}
        today="2026-07-29"
        onEvaluation={vi.fn()}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Registra tu primer cliente",
    );
  });
});
