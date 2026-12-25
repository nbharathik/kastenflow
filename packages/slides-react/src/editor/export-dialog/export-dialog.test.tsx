import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountDialogs } from "../dialogs/test-kit.tsx";
import { openExport } from "./choices.ts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));

async function opened() {
  const actions = { exportAs: vi.fn(), pdf: vi.fn(), png: vi.fn(), print: vi.fn() };
  const kit = await mountDialogs({ dialog: "export", prepare: (engine) => void engine.apply("set_slide_steps", { slide: engine.deck.slides[0]!.id, steps: 2 }) });
  act(() => void (kit.ui.actions = actions));
  return { ...kit, actions };
}

describe("Export", () => {
  it("saves a PDF of each slide once, unless told otherwise, and handouts as asked", async () => {
    const { actions } = await opened();
    fireEvent.click(button("Export"));
    expect(actions.pdf).toHaveBeenCalledWith({ steps: "final", notes: false });
    cleanup();
    const again = await opened();
    pick("Handout");
    pick("Three slides to a page, with lines to write on");
    fireEvent.click(button("Export"));
    expect(again.actions.pdf).toHaveBeenCalledWith({ steps: "final", notes: false, perPage: 3 });
  });

  it("asks how steps go to PowerPoint, and has the answer the next time", async () => {
    const { actions } = await opened();
    pick("PowerPoint");
    pick("A slide for every step");
    fireEvent.click(button("Export"));
    expect(actions.exportAs).toHaveBeenCalledWith("pptx", { scope: "all", steps: "expand", notes: true, animations: "still" });
    cleanup();
    const again = await opened();
    fireEvent.click(button("Export"));
    expect(again.actions.exportAs).toHaveBeenCalledWith("pptx", { scope: "all", steps: "expand", notes: true, animations: "still" });
  });

  it("makes a PowerPoint file of the open slide alone, and asks that anew each time", async () => {
    const { actions } = await opened();
    pick("PowerPoint");
    pick("Only the slide being edited");
    fireEvent.click(button("Export"));
    expect(actions.exportAs).toHaveBeenCalledWith("pptx", expect.objectContaining({ scope: "current" }));
    cleanup();
    const again = await opened();
    fireEvent.click(button("Export"));
    expect(again.actions.exportAs).toHaveBeenCalledWith("pptx", expect.objectContaining({ scope: "all" }));
  });

  it("leaves the notes out of a web page each time, unless they are asked for", async () => {
    const { actions } = await opened();
    pick("Web page");
    fireEvent.click(screen.getByRole("checkbox", { name: "Speaker notes in the page" }));
    fireEvent.click(button("Export"));
    expect(actions.exportAs).toHaveBeenCalledWith("html", { notes: true, voice: true });
    cleanup();
    const again = await opened();
    fireEvent.click(button("Export"));
    expect(again.actions.exportAs).toHaveBeenCalledWith("html", { notes: false, voice: true });
  });

  it("opens at Print when that was asked for, and closes for the system's window", async () => {
    const kit = await opened();
    act(() => kit.ui.openDialog(null));
    await act(async () => openExport(kit.ui, "print"));
    fireEvent.click(button("Print…"));
    expect(kit.actions.print).toHaveBeenCalledWith({ steps: "final", notes: false });
    expect(kit.ui.state.dialog).toBeNull();
  });

  it("cannot save where the host cannot", async () => {
    await mountDialogs({ dialog: "export" });
    expect(button("Export").hasAttribute("disabled")).toBe(true);
  });
});
