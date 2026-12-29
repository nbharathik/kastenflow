// The small bar at what is picked: what it holds for each kind of thing, when it is away, and its keys.

import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { newDeck } from "../../../test/engine.ts";
import { shape, textBox } from "../../factory.ts";
import { MemoryHost } from "../../memory-host.ts";
import { EditorSession } from "../../session/session.ts";
import { EditorUi } from "../../ui-state.ts";
import { SlideCanvas } from "../SlideCanvas.tsx";

afterEach(cleanup);

// The page reads pointer capture, which jsdom has no notion of.
beforeAll(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
});

async function open() {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  const ui = new EditorUi();
  ui.setZoom(1);
  session.slides.add({ layout: "blank" });
  const [words, plain, picture] = session.elements.insert([
    textBox({ x: 100, y: 200, w: 300, h: 60 }, "Hello"),
    shape("rect", { x: 500, y: 200, w: 100, h: 100 }),
    { type: "image", id: "", src: "assets/a.png", x: 100, y: 350, w: 100, h: 80 } as unknown as Element,
  ]) as [string, string, string];
  session.select([]);
  const view = render(<SlideCanvas session={session} ui={ui} />);
  const bar = () => view.container.querySelector<HTMLElement>(".ks-selbar");
  const names = () => [...(bar()?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label"));
  const stage = () => view.container.querySelector<HTMLElement>(".ks-stage")!;
  return { session, ui, view, bar, names, stage, words, plain, picture };
}

describe("the small bar at what is picked", () => {
  it("is not there with nothing picked, and has what the thing needs", async () => {
    const { session, bar, names, words, plain, picture } = await open();
    expect(bar()).toBeNull();
    act(() => session.select([words]));
    expect(names()).toEqual(["Decrease font size", "Font sizes", "Increase font size", "Bold", "Text colour", "Order", "Link", "More"]);
    act(() => session.select([plain]));
    expect(names()).toEqual(["Fill colour", "Border colour", "Order", "Link", "More"]);
    act(() => session.select([picture]));
    expect(names()).toEqual(["Crop picture", "Replace picture", "Add a description", "Order", "More"]);
    act(() => session.select([words, plain]));
    expect(names()).toEqual(["Group", "Align", "Tidy up", "Order", "More"]);
  });

  it("is away while a box is open with only the caret in it, and while something is dragged", async () => {
    const { session, bar, words, view } = await open();
    act(() => session.startEditing(words));
    expect(bar()).toBeNull();
    act(() => session.stopEditing());
    act(() => session.select([words]));
    expect(bar()).not.toBeNull();
    const page = view.container.querySelector<HTMLElement>(".ks-page")!;
    fireEvent.pointerDown(page, { clientX: 390, clientY: 250, button: 0, pointerId: 1 });
    fireEvent.pointerMove(page, { clientX: 430, clientY: 290, pointerId: 1 });
    expect(bar()).toBeNull();
    fireEvent.pointerUp(page, { clientX: 430, clientY: 290, pointerId: 1 });
    expect(bar()).not.toBeNull();
  });

  it("is reached with Alt+F10, walked with the arrows and left with Escape, and its keys leave the slide alone", async () => {
    const { session, bar, stage, plain } = await open();
    act(() => session.select([plain]));
    stage().focus();
    fireEvent.keyDown(stage(), { key: "F10", altKey: true });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Fill colour");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Border colour");
    fireEvent.keyDown(document.activeElement!, { key: "Delete" });
    expect(session.slide.elements.some((element) => element.id === plain)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(stage());
    expect(session.state.selection).toEqual([plain]);
    expect(bar()).not.toBeNull();
  });

  it("offers to unlock what is locked, and the format options in its menu", async () => {
    const { session, ui, bar, names, plain } = await open();
    act(() => session.elements.lock(true, [plain]));
    act(() => session.select([plain]));
    expect(names()).toEqual(["Unlock", "More"]);
    fireEvent.click(within(bar()!).getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Format options/ }));
    expect(ui.state.panel).toBe("format");
  });
});
