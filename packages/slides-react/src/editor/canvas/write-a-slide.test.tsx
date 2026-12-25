// A slide is written with the keyboard alone: a new slide takes the first letters as its title, and Tab and Enter go from box to box.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { installDomShims } from "../../text/test-support.ts";
import { MemoryHost } from "../memory-host.ts";
import { addSlide } from "../new-slide.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { readyWhenNew } from "./ready.ts";
import { SlideCanvas } from "./SlideCanvas.tsx";

afterEach(cleanup);

beforeAll(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
  installDomShims();
});

async function open(layout?: string) {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  const ui = new EditorUi();
  ui.setZoom(1);
  const view = render(<SlideCanvas session={session} ui={ui} />);
  act(() => void addSlide(session, ui, layout ? { layout } : {}));
  const stage = view.container.querySelector<HTMLElement>(".ks-stage")!;
  /** A key where the focus is: in the open box, or on the slide. */
  const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(view.container.querySelector(".ks-text-editing") ?? stage, { key, keyCode: { Tab: 9, Enter: 13, Escape: 27 }[key] ?? 0, ...init });
  const write = (words: string) => act(() => ui.state.text!.insertText(words));
  const slot = (role: string) => session.slide.elements.find((e) => e.placeholder === role);
  const wordsIn = (role: string): string => {
    const element = slot(role);
    return element?.type === "text" ? element.text.paragraphs.map((p) => p.runs.map((r) => r.t).join("")).join("/") : "";
  };
  return { session, ui, view, press, write, slot, wordsIn };
}

describe("a new slide", () => {
  it("has its title picked, so the first letters are the title's", async () => {
    const { session, press, write, slot, wordsIn } = await open("title-body");
    expect(session.state.selection).toEqual([slot("title")!.id]);
    press("W");
    write("hy search fails");
    press("Escape");
    expect(wordsIn("title")).toBe("Why search fails");
    expect(session.slide.elements).toHaveLength(2);
  });

  it("takes the first letters as a title when it is blank, in one step of undo", async () => {
    const { session, press, write, wordsIn } = await open();
    expect(session.slide.elements).toEqual([]);
    press("R");
    write("esults");
    press("Escape");
    expect(session.slide.elements.map((e) => e.type)).toEqual(["text"]);
    expect(wordsIn("title")).toBe("Results");
    act(() => session.undo());
    expect(session.slide.elements).toEqual([]);
  });

  it("is what a deck with nothing in it opens on, and a deck with words in it does not", async () => {
    const { session, slot } = await open("title-body");
    act(() => session.select([]));
    // Two slides: somebody began already.
    act(() => readyWhenNew(session));
    expect(session.state.selection).toEqual([]);
    act(() => void session.slides.remove([session.deck.slides[0]!.id]));
    act(() => session.select([]));
    act(() => readyWhenNew(session));
    expect(session.state.selection).toEqual([slot("title")!.id]);
  });

  it("gives the letters back to the tools after Escape, and after a click", async () => {
    const first = await open();
    first.press("Escape");
    first.press("r");
    expect(first.session.slide.elements.map((e) => e.type)).toEqual(["shape"]);
    cleanup();
    const second = await open();
    fireEvent.pointerDown(second.view.container.querySelector(".ks-page")!, { button: 0, clientX: 700, clientY: 400 });
    fireEvent.pointerUp(second.view.container.querySelector(".ks-page")!, { button: 0, clientX: 700, clientY: 400 });
    second.press("r");
    expect(second.session.slide.elements.map((e) => e.type)).toEqual(["shape"]);
  });
});

describe("going from box to box", () => {
  it("goes to the text on Enter in the title, and to and fro with Tab outside a list", async () => {
    const { session, press, write, slot, wordsIn } = await open("two-columns");
    press("T");
    press("Enter");
    expect(session.state.editing).toBe(slot("body")!.id);
    expect(wordsIn("title")).toBe("T");
    press("Tab");
    expect(session.state.editing).toBe(slot("body2")!.id);
    press("Tab", { shiftKey: true });
    expect(session.state.editing).toBe(slot("body")!.id);
    write("a point");
    // In a list Tab moves the item in, as before.
    press("Tab");
    expect(session.state.editing).toBe(slot("body")!.id);
    press("Escape");
    const body = slot("body")!;
    expect(body.type === "text" && body.text.paragraphs[0]).toMatchObject({ list: "bullet", level: 1 });
  });

  it("gives a slide that is a title alone a box for the text", async () => {
    const { session, press, slot } = await open();
    press("A");
    press("Enter");
    expect(session.state.editing).toBe(slot("body")?.id);
    expect(slot("title")).toBeDefined();
  });

  it("takes that box back with Ctrl+Z while nothing is written in it", async () => {
    const { session, press, write, slot, wordsIn } = await open();
    press("A");
    press("Enter");
    press("z", { ctrlKey: true });
    expect(session.state.editing).toBeNull();
    expect(slot("body")).toBeUndefined();
    expect(wordsIn("title")).toBe("A");
    act(() => session.redo());
    act(() => session.startEditing(slot("body")!.id));
    // Words of its own are undone first.
    write("one");
    press("z", { ctrlKey: true });
    expect(session.state.editing).toBe(slot("body")!.id);
  });

  it("breaks a line in a title with Shift+Enter", async () => {
    const { session, press, slot } = await open("title-body");
    press("A");
    press("Enter", { shiftKey: true });
    expect(session.state.editing).toBe(slot("title")!.id);
  });

  it("adds the next slide while a box is open: undo takes the slide away and leaves the words", async () => {
    const { session, ui, press, write, wordsIn } = await open("title-body");
    press("O");
    write("ne");
    const first = session.state.slideId;
    act(() => void addSlide(session, ui, { layout: "title-body" }));
    expect(session.state.slideId).not.toBe(first);
    act(() => session.undo());
    act(() => session.goTo(first));
    expect(wordsIn("title")).toBe("One");
  });
});

describe("a list begun by typing on its slot", () => {
  it("has its bullet from the first letter", async () => {
    const { session, press, write, slot } = await open("title-body");
    act(() => session.select([slot("body")!.id]));
    press("F");
    write("irst");
    press("Escape");
    const body = slot("body")!;
    expect(body.type === "text" && body.text.paragraphs[0]).toMatchObject({ list: "bullet", runs: [{ t: "First" }] });
    act(() => session.undo());
    expect(session.slide.elements).toHaveLength(2);
    const again = slot("body")!;
    expect(again.type === "text" && again.text.paragraphs[0]?.runs[0]?.t).toBe("");
  });
});

describe("the link card of an open box", () => {
  it("can be pressed: the box stays open and the words get the link", async () => {
    const { session, press, write, slot } = await open("title-body");
    press("S");
    write("ee this");
    press("a", { ctrlKey: true });
    press("k", { ctrlKey: true });
    const field = await screen.findByRole("textbox", { name: "Link address" });
    fireEvent.pointerDown(field, { button: 0 });
    fireEvent.change(field, { target: { value: "example.org" } });
    const apply = screen.getByRole("button", { name: "Apply" });
    fireEvent.pointerDown(apply, { button: 0 });
    fireEvent.click(apply);
    expect(session.state.editing).toBe(slot("title")!.id);
    press("Escape");
    expect(JSON.stringify(slot("title"))).toContain("https://example.org");
  });
});

describe("the slot for code", () => {
  it("holds a code block once it is left, written as it was typed, in one step of undo", async () => {
    const { session, press, write, slot } = await open("code");
    act(() => session.select([slot("code")!.id]));
    press("i");
    write('f "a" -- b:');
    press("Enter");
    press("Tab");
    write("pass");
    press("Escape");
    expect(slot("code")).toMatchObject({ type: "code", code: 'if "a" -- b:\n    pass', language: "python" });
    expect(session.state.selection).toEqual([slot("code")!.id]);
    act(() => session.undo());
    expect(slot("code")).toMatchObject({ type: "text", text: { paragraphs: [{ runs: [{ t: "" }] }] } });
  });

  it("leaves code that was there as text alone", async () => {
    const { session, press, slot } = await open("code");
    const id = slot("code")!.id;
    act(() => session.elements.setText(id, { paragraphs: [{ runs: [{ t: "x = 1" }] }] }));
    act(() => session.startEditing(id));
    press("Escape");
    expect(slot("code")?.type).toBe("text");
  });
});

describe("the slot for a picture", () => {
  it("opens the images for it on Enter", async () => {
    const { session, ui, press, slot } = await open("title-image");
    const picture = slot("image")!;
    act(() => session.select([picture.id]));
    press("Enter");
    expect(ui.state).toMatchObject({ galleryOpen: true, gallerySlot: picture.id });
    expect(session.state.editing).toBeNull();
  });
});
