// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { navigation } from "../../../app/navigation";
import { MobileNavigation } from "./MobileNavigation";

afterEach(cleanup);

describe("MobileNavigation", () => {
  it("expone accesos primarios y el resto del menú", () => {
    const onNavigate = vi.fn();
    const onMore = vi.fn();
    render(
      <MobileNavigation
        view="dashboard"
        items={navigation}
        onNavigate={onNavigate}
        onMore={onMore}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cartera" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir más secciones" }));
    expect(onNavigate).toHaveBeenCalledWith("portfolio");
    expect(onMore).toHaveBeenCalledOnce();
  });
});
