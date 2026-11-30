// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Planilla from "../src/Planilla";
import { demoState } from "../src/domain";
import { executeBatch } from "../src/batch";
import { ApiError, load, mutateBatch, type Snapshot } from "../src/api";
vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
      public operationIndex?: number,
    ) {
      super(message);
    }
  },
  mutateBatch: vi.fn(),
  load: vi.fn(),
}));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function Harness() {
  const [snapshot, setSnapshot] = useState<Snapshot>({
    state: demoState(),
    revision: 0,
  });
  return (
    <Planilla
      snapshot={snapshot}
      demo={false}
      onSnapshot={setSnapshot}
      onDirtyChange={vi.fn()}
    />
  );
}
function startClientEdit(name = "Carolina Nueva") {
  fireEvent.doubleClick(
    screen.getByRole("gridcell", { name: "Cliente, fila 1" }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Cliente" }), {
    target: { value: name },
  });
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Cliente" }), {
    key: "Enter",
  });
}
describe("sheet interactions", () => {
  it("protects typed drafts before leaving the cell and preserves multiline notes", () => {
    const onDirtyChange = vi.fn();
    render(
      <Planilla
        snapshot={{ state: demoState(), revision: 0 }}
        demo={false}
        onSnapshot={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );
    fireEvent.doubleClick(
      screen.getByRole("gridcell", { name: "Notas, fila 1" }),
    );
    const notes = screen.getByRole("textbox", { name: "Notas" });
    fireEvent.change(notes, {
      target: { value: "Primera línea\nSegunda línea" },
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    fireEvent.keyDown(notes, { key: "Enter" });
    expect(
      screen.getByRole("gridcell", { name: "Notas, fila 1" }).textContent,
    ).toBe("Primera línea\nSegunda línea");
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(
      screen.getByRole("dialog", { name: "Revisar cambios" }),
    ).toBeTruthy();
    expect(mutateBatch).not.toHaveBeenCalled();
  });
  it("keeps edits across sheets and persists only after review", async () => {
    vi.mocked(mutateBatch).mockImplementation(
      async (_demo, previous, commands) => ({
        state: executeBatch(previous.state, commands),
        revision: previous.revision + 1,
      }),
    );
    render(<Harness />);
    startClientEdit();
    expect(mutateBatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Productos" }));
    fireEvent.click(screen.getByRole("button", { name: "Clientes" }));
    expect(screen.getByText("Carolina Nueva")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(
      screen.getByRole("dialog", { name: "Revisar cambios" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar todo" }));
    await waitFor(() => expect(mutateBatch).toHaveBeenCalledTimes(1));
    expect(vi.mocked(mutateBatch).mock.calls[0][2][0]).toMatchObject({
      type: "client",
      client: { name: "Carolina Nueva" },
    });
    await waitFor(() =>
      expect(screen.getByText("Cambios guardados.")).toBeTruthy(),
    );
  });
  it("pastes a block without saving and rejects a block touching a calculated cell", () => {
    render(<Harness />);
    const cell = screen.getByRole("gridcell", { name: "Cliente, fila 1" });
    fireEvent.focus(cell);
    fireEvent.paste(cell, {
      clipboardData: {
        getData: () => "Ana\t56911111111\tNota\nBerta\t56922222222\tOtra",
      },
    });
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("Berta")).toBeTruthy();
    expect(mutateBatch).not.toHaveBeenCalled();
    fireEvent.paste(cell, {
      clipboardData: { getData: () => "Incorrecta\t1\tnota\t99" },
    });
    expect(screen.getByRole("alert").textContent).toContain(
      "No se puede pegar",
    );
    expect(screen.queryByText("Incorrecta")).toBeNull();
  });
  it("cancels a cell edit with Escape and navigates past read-only cells", async () => {
    render(<Harness />);
    fireEvent.doubleClick(
      screen.getByRole("gridcell", { name: "Cliente, fila 1" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Cliente" }), {
      target: { value: "Descartar" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Cliente" }), {
      key: "Escape",
    });
    expect(
      screen.getByRole("gridcell", { name: "Cliente, fila 1" }).textContent,
    ).toBe("Carolina Muñoz");
    const user = userEvent.setup();
    const readOnly = screen.getByRole("gridcell", { name: "Pedidos, fila 1" });
    await user.click(readOnly);
    await user.keyboard("{Enter}{ArrowRight}");
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe(
        "Por cobrar, fila 1",
      ),
    );
  });
  it("reuses the mutation identifier after an uncertain network result", async () => {
    vi.mocked(mutateBatch)
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(async (_demo, previous, commands) => ({
        state: executeBatch(previous.state, commands),
        revision: previous.revision + 1,
      }));
    const handle =
      React.createRef<import("../src/sheet-dialog").PlanillaHandle>();
    render(
      <Planilla
        ref={handle}
        snapshot={{ state: demoState(), revision: 0 }}
        demo={false}
        onSnapshot={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );
    startClientEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar todo" }));
    const retry = await screen.findByRole("button", {
      name: "Reintentar guardado",
    });
    act(() => handle.current?.reviewSave());
    fireEvent.click(retry);
    await waitFor(() => expect(mutateBatch).toHaveBeenCalledTimes(2));
    expect(vi.mocked(mutateBatch).mock.calls[0][3]).toBe(
      vi.mocked(mutateBatch).mock.calls[1][3],
    );
  });
  it("requires an explicit choice when the same cell changed in another window", async () => {
    vi.mocked(mutateBatch).mockRejectedValueOnce(
      new ApiError("Los datos cambiaron.", 409),
    );
    const state = demoState();
    state.clients[0].name = "Cambio de otra ventana";
    vi.mocked(load).mockResolvedValue({ state, revision: 1 });
    render(<Harness />);
    startClientEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar todo" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Recargar y revisar" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Conservar actual" }),
    );
    expect(screen.getByText("Cambio de otra ventana")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "Guardar cambios" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
  it("virtualizes a thousand clients instead of mounting every row", () => {
    const state = demoState();
    state.clients = Array.from({ length: 1000 }, (_, i) => ({
      id: `c${i}`,
      name: `Cliente ${i}`,
      phone: "",
      notes: "",
    }));
    render(
      <Planilla
        snapshot={{ state, revision: 0 }}
        demo={false}
        onSnapshot={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );
    const grid = screen.getByRole("grid");
    expect(grid.getAttribute("aria-rowcount")).toBe("1001");
    expect(within(grid).getAllByRole("row").length).toBeLessThan(100);
  });
});
