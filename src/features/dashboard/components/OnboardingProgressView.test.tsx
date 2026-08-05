// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnboardingProgressView } from "./OnboardingProgressView";

afterEach(cleanup);

describe("OnboardingProgressView", () => {
  it("resume y pliega la guía", () => {
    const onToggle = vi.fn();
    render(
      <OnboardingProgressView
        steps={[["Empresa creada", true], ["WhatsApp conectado", false]]}
        collapsed={false}
        onToggle={onToggle}
      />,
    );
    expect(screen.getByText("1 de 2 pasos completados")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar guía del piloto" }));
    expect(onToggle).toHaveBeenCalledOnce();
  });
});
