// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskAgendaToolbar } from "./TaskAgendaToolbar";

afterEach(cleanup);

describe("TaskAgendaToolbar", () => {
  it("propaga búsqueda y prioridad", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(); const onPriority = vi.fn();
    render(<TaskAgendaToolbar search="" priority="all" onSearch={onSearch} onPriority={onPriority} />);
    await user.type(screen.getByRole("textbox", { name: "Buscar tareas" }), "Mercado");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filtrar tareas por prioridad" }), "alta");
    expect(onSearch).toHaveBeenCalled(); expect(onPriority).toHaveBeenCalledWith("alta");
  });
});
