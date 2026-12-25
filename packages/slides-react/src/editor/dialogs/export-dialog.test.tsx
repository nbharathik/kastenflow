import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountDialogs, withSteps } from "./test-kit.tsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const EVERY_STEP = "A picture for every step of a slide that has steps";

describe("Export, opened on pictures", () => {
  it("saves every slide once, at twice the size, unless told otherwise", async () => {
    const png = vi.fn();
    const kit = await mountDialogs({ dialog: "png" });
    act(() => void (kit.ui.actions = { png }));
    fireEvent.click(button("Save pictures"));
    expect(png).toHaveBeenCalledWith({ scope: "all", scale: 2, steps: "final" });
    expect(kit.ui.state.dialog).toBeNull();
  });

  it("takes the choices made, and begins with them the next time, for all the slides again", async () => {
    const png = vi.fn();
    const kit = await mountDialogs({ dialog: "png", prepare: withSteps });
    act(() => void (kit.ui.actions = { png }));
    pick(EVERY_STEP);
    pick("Only the slide being edited");
    pick("Four pixels to a unit: 3840 pixels wide");
    fireEvent.click(button("Save pictures"));
    expect(png).toHaveBeenLastCalledWith({ scope: "current", scale: 4, steps: "each" });
    act(() => kit.ui.openDialog("png"));
    fireEvent.click(button("Save pictures"));
    expect(png).toHaveBeenLastCalledWith({ scope: "all", scale: 4, steps: "each" });
  });

  it("says how large the pictures will be", async () => {
    await mountDialogs({ dialog: "png" });
    expect(screen.getByText("1920 × 1080 pixels")).toBeTruthy();
    pick("One pixel to a unit: 960 pixels wide");
    expect(screen.getByText("960 × 540 pixels")).toBeTruthy();
    pick("Four pixels to a unit: 3840 pixels wide");
    expect(screen.getByText("3840 × 2160 pixels")).toBeTruthy();
  });

  it("does not ask about steps where no slide has any", async () => {
    await mountDialogs({ dialog: "png" });
    expect(screen.queryByRole("radio", { name: EVERY_STEP })).toBeNull();
  });

  it("cannot save where the host cannot, and can be cancelled", async () => {
    const kit = await mountDialogs({ dialog: "png" });
    expect(button("Save pictures").hasAttribute("disabled")).toBe(true);
    fireEvent.click(button("Cancel"));
    expect(kit.ui.state.dialog).toBeNull();
  });
});

describe("Export, opened on a web page", () => {
  const NOTES = "Speaker notes in the page";

  it("leaves the speaker notes out unless the switch is turned on", async () => {
    const exportAs = vi.fn();
    const kit = await mountDialogs({ dialog: "web" });
    act(() => void (kit.ui.actions = { exportAs }));
    expect((screen.getByRole("checkbox", { name: NOTES }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(button("Save web page"));
    expect(exportAs).toHaveBeenCalledWith("html", { notes: false });
    expect(kit.ui.state.dialog).toBeNull();
  });

  it("puts the notes in when asked", async () => {
    const exportAs = vi.fn();
    const kit = await mountDialogs({ dialog: "web" });
    act(() => void (kit.ui.actions = { exportAs }));
    fireEvent.click(screen.getByRole("checkbox", { name: NOTES }));
    fireEvent.click(button("Save web page"));
    expect(exportAs).toHaveBeenCalledWith("html", { notes: true });
  });

  it("cannot save where the host cannot", async () => {
    await mountDialogs({ dialog: "web" });
    expect(button("Save web page").hasAttribute("disabled")).toBe(true);
  });
});

describe("Export, opened on PowerPoint and the outline", () => {
  it("animates the steps unless told otherwise", async () => {
    const exportAs = vi.fn();
    const kit = await mountDialogs({ dialog: "pptx", prepare: withSteps });
    act(() => void (kit.ui.actions = { exportAs }));
    fireEvent.click(button("Save PowerPoint"));
    expect(exportAs).toHaveBeenLastCalledWith("pptx", { notes: true, steps: "animate" });
    act(() => kit.ui.openDialog("pptx"));
    pick("A slide for each step");
    fireEvent.click(button("Save PowerPoint"));
    expect(exportAs).toHaveBeenLastCalledWith("pptx", { notes: true, steps: "expand" });
  });

  it("goes from one kind of file to another in place, and shows the words of the outline", async () => {
    const exportAs = vi.fn();
    const kit = await mountDialogs({ dialog: "export" });
    act(() => void (kit.ui.actions = { exportAs }));
    pick("Markdown outline");
    expect(screen.getByLabelText("The beginning of the outline").textContent).toContain("# Dialogs");
    fireEvent.click(button("Save outline"));
    expect(exportAs).toHaveBeenCalledWith("markdown", { notes: true });
  });
});
