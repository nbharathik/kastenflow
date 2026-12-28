import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chromeOf } from "../chrome/chrome.ts";
import { shape, textBox } from "../factory.ts";
import { button, click, isDisabled, nextFrame, openEditor, row } from "../menus/testing.ts";
import { Toolbar } from "./Toolbar.tsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** `formatting` is the choice in the View menu that makes the row follow what is picked. */
async function setup(formatting = false) {
  const editor = await openEditor();
  chromeOf(editor.ui).setFormatBar(formatting);
  render(<Toolbar session={editor.session} ui={editor.ui} />);
  return editor;
}

/** The names of the buttons in the bar, in order; Undo and Redo name what they would undo, which is not what is looked at here. */
function barNames(): string[] {
  return within(screen.getByRole("toolbar"))
    .getAllByRole("button")
    .map((b) => (b.getAttribute("aria-label") ?? "").replace(/^(Undo|Redo) .*/, "$1"));
}

/** The row as it always stands. */
const ROW = ["Undo", "Redo", "Text box", "Picture", "Shape", "Icon", "Table", "Chart", "Diagram", "More to insert", "Layout", "Theme", "Design ideas", "Format options"];

describe("the toolbar", () => {
  it("has what goes on the slide, in words, and the slide's own at the right, and is a toolbar", async () => {
    const { session } = await setup();
    act(() => session.select([]));
    expect(barNames()).toEqual(ROW);
    // The groups are named for a screen reader.
    for (const group of ["History", "Insert", "Slide"]) expect(screen.getByRole("group", { name: group }), group).toBeTruthy();
  });

  it("stays as it is whatever is picked", async () => {
    const { session } = await setup();
    act(() => void session.elements.insert([textBox({ x: 40, y: 40, w: 300, h: 60 }, "Words")]));
    expect(session.state.selection).toHaveLength(1);
    expect(barNames()).toEqual(ROW);
  });

  it("swaps to the tools for a text box when the person wants formatting there, and leaves out what does not apply", async () => {
    const { session } = await setup(true);
    act(() => {
      const [id] = session.elements.insert([textBox({ x: 40, y: 40, w: 300, h: 60 }, "Words")]) as [string];
      session.select([id]);
    });
    expect(barNames()).toEqual([
      "Undo", "Redo", "Paint format",
      "Text style", "Font", "Decrease font size", "Font sizes", "Increase font size",
      "Bold", "Italic", "Underline", "Strikethrough", "Text colour", "Highlight colour", "Insert link",
      "Align", "Line and paragraph spacing", "Bulleted list", "Numbered list", "Bullets and numbering", "Decrease indent", "Increase indent", "Clear formatting",
      "Fill colour", "Border colour", "Border weight", "Border dash", "Shadow", "Opacity",
      "Order", "Align objects", "Animate",
      "Format options",
    ]);
    // Nothing is greyed: the tools for adding things are not here at all.
    expect(screen.queryByRole("button", { name: "Text box" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Background" })).toBeNull();
  });

  it("keeps the font and the paragraph out of the bar for a picture, which has no words", async () => {
    const { session } = await setup(true);
    act(() => {
      const [id] = session.elements.insert([{ type: "image", id: "", src: "assets/x.png", x: 0, y: 0, w: 100, h: 100 } as Element]) as [string];
      session.select([id]);
    });
    expect(barNames()).toEqual(["Undo", "Redo", "Paint format", "Border colour", "Border weight", "Border dash", "Shadow", "Opacity", "Order", "Align objects", "Animate", "Format options"]);
  });

  it("comes back to the insert tools when the selection is cleared", async () => {
    const { session } = await setup(true);
    act(() => {
      const [id] = session.elements.insert([textBox({ x: 40, y: 40, w: 300, h: 60 }, "Words")]) as [string];
      session.select([id]);
    });
    expect(screen.queryByRole("button", { name: "Bold" })).toBeTruthy();
    act(() => session.select([]));
    expect(screen.queryByRole("button", { name: "Bold" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Text box" })).toBeTruthy();
  });

  it("opens the format options from the button at its right edge, and shows them open", async () => {
    const { session, ui } = await setup(true);
    act(() => void session.elements.insert([shape("rect", { x: 10, y: 10, w: 50, h: 50 })]));
    expect(button("Format options").getAttribute("aria-pressed")).toBe("false");
    click(button("Format options"));
    expect(ui.state.panel).toBe("format");
    expect(button("Format options").getAttribute("aria-pressed")).toBe("true");
  });

  it("does not take the focus from a text box: its buttons are marked and the mouse leaves the focus", async () => {
    await setup();
    for (const b of within(screen.getByRole("toolbar")).getAllByRole("button")) expect(b.hasAttribute("data-ks-keep-focus"), b.getAttribute("aria-label") ?? "").toBe(true);
    const pressed = fireEvent.mouseDown(button("Table"));
    // fireEvent returns false when a handler called preventDefault, which is what keeps the focus where it is.
    expect(pressed).toBe(false);
  });
});

describe("undo, redo and the menus", () => {
  it("say what they would undo, and are on only when there is something to do", async () => {
    const { session } = await setup();
    expect(isDisabled(button(/^Undo/))).toBe(true);
    expect(isDisabled(button(/^Redo/))).toBe(true);
    act(() => void session.elements.insert([shape("rect", { x: 10, y: 10, w: 50, h: 50 })]));
    expect(button(/^Undo/).getAttribute("aria-label")).toBe("Undo Add elements");
    expect(button(/^Undo/).getAttribute("data-tip")).toMatch(/^Undo Add elements \((Ctrl\+Z|⌘Z)\)$/);
    click(button(/^Undo/));
    expect(session.slide.elements.some((e) => e.type === "shape")).toBe(false);
    expect(button(/^Redo/).getAttribute("aria-label")).toBe("Redo Add elements");
    click(button(/^Redo/));
    expect(session.slide.elements.some((e) => e.type === "shape")).toBe(true);
  });

  it("closes the menu on a second click on the button", async () => {
    await setup();
    click(button("Picture"));
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.pointerDown(button("Picture"));
    click(button("Picture"));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("what goes on the slide", () => {
  it("puts a text box on the slide at once instead of arming a tool", async () => {
    const { session } = await setup();
    const before = session.slide.elements.length;
    click(button("Text box"));
    expect(session.state.tool).toBe("select");
    expect(session.slide.elements).toHaveLength(before + 1);
    expect(session.state.editing).toBe(session.slide.elements.at(-1)?.id);
  });

  it("arms a shape from the grid of outlines, grouped by title", async () => {
    const { session } = await setup();
    click(button("Shape"));
    const grid = screen.getByRole("dialog", { name: "Shapes" });
    for (const group of ["Shapes", "Stars", "Arrows", "Callouts", "Flowchart"]) expect(within(grid).getByRole("group", { name: group })).toBeTruthy();
    // Each cell is a small drawing of the shape.
    expect(within(grid).getByRole("button", { name: "Oval" }).querySelector("path")?.getAttribute("d")).toMatch(/^M/);
    click(within(grid).getByRole("button", { name: "Oval" }));
    expect(session.state.tool).toBe("shape:ellipse");
    expect(screen.queryByRole("dialog", { name: "Shapes" })).toBeNull();
    expect(button("Shape").getAttribute("aria-pressed")).toBe("true");
    click(button("Shape"));
    expect(within(screen.getByRole("dialog", { name: "Shapes" })).getByRole("button", { name: "Oval" }).className).toContain("is-on");
  });

  it("moves between the shapes with the arrow keys, and closes on Escape", async () => {
    await setup();
    fireEvent.click(button("Shape"));
    await nextFrame();
    const grid = screen.getByRole("dialog", { name: "Shapes" });
    const first = within(grid).getByRole("button", { name: "Rectangle" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(within(grid).getByRole("button", { name: "Rounded rectangle" }));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Shapes" })).toBeNull();
  });

  it("arms a line, an arrow or a connector, and opens the image sources", async () => {
    const { session, ui } = await setup();
    click(button("More to insert"));
    click(row("Line"));
    click(row(/^Curved arrow connector/));
    expect(session.state.tool).toBe("arrow:curved");
    expect(button("More to insert").getAttribute("aria-pressed")).toBe("true");
    click(button("Picture"));
    click(row(/^Image from the gallery/));
    expect(ui.state.galleryOpen).toBe(true);
  });
});

describe("the slide's own buttons", () => {
  it("change the layout, checking the one in use", async () => {
    const { session } = await setup();
    click(button("Layout"));
    expect(row("Title").getAttribute("aria-checked")).toBe("true");
    click(row("Two columns"));
    expect(session.slide.layout).toBe("two-columns");
    click(button("Layout"));
    expect(row("Two columns").getAttribute("aria-checked")).toBe("true");
    // One row for each layout, and the choice at their end.
    expect(screen.getAllByRole("menuitemcheckbox").length).toBe(session.deck.theme.layouts.length + 1);
  });

  it("open the themes panel, and the design ideas, and show them open", async () => {
    const { ui } = await setup();
    expect(button("Theme").getAttribute("aria-pressed")).toBe("false");
    click(button("Theme"));
    expect(ui.state.panel).toBe("themes");
    expect(button("Theme").getAttribute("aria-pressed")).toBe("true");
    click(button("Design ideas"));
    expect(ui.state.panel).toBe("ideas");
    expect(button("Theme").getAttribute("aria-pressed")).toBe("false");
    expect(button("Design ideas").getAttribute("aria-pressed")).toBe("true");
    click(button("Design ideas"));
    expect(ui.state.panel).toBeNull();
  });

  it("open the dialog of layouts from the end of the layout list", async () => {
    const { ui } = await setup();
    click(button("Layout"));
    click(row(/^Change layout/));
    expect(ui.state.dialog).toBe("layouts");
  });
});

describe("tooltips", () => {
  it("come from the toolbar itself, with the keys, after a short wait, so the row cannot clip them", async () => {
    const { session } = await setup(true);
    act(() => {
      const [id] = session.elements.insert([textBox({ x: 40, y: 40, w: 300, h: 60 }, "Words")]) as [string];
      session.select([id]);
    });
    const bold = button("Bold");
    fireEvent.mouseOver(bold);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toMatch(/^Bold \((Ctrl\+B|⌘B)\)$/);
    fireEvent.mouseDown(bold);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("the keyboard", () => {
  it("goes from button to button with Left and Right, skipping what is off", async () => {
    await setup();
    button("Picture").focus();
    fireEvent.keyDown(button("Picture"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(button("Shape"));
    fireEvent.keyDown(button("Shape"), { key: "ArrowLeft" });
    fireEvent.keyDown(button("Picture"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(button("Text box"));
    // Before it, Undo and Redo are off, and so cannot be reached.
    fireEvent.keyDown(button("Text box"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(button("Text box"));
  });

  it("opens a dropdown with the keyboard so that its first row is ready, and gives the focus back", async () => {
    await setup();
    button("Picture").focus();
    // A click made by the keyboard has no detail.
    fireEvent.click(button("Picture"));
    await nextFrame();
    expect(document.activeElement).toBe(row(/^Image from computer/));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(/^Image from the gallery/));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button("Picture"));
  });

  it("keeps a key pressed in an open dropdown from the editor's shortcuts", async () => {
    const { session } = await setup();
    act(() => void session.elements.insert([shape("rect", { x: 10, y: 10, w: 50, h: 50 })]));
    button("Picture").focus();
    fireEvent.click(button("Picture"));
    await nextFrame();
    const seen = vi.fn();
    document.body.addEventListener("keydown", seen);
    fireEvent.keyDown(document.activeElement!, { key: "Delete" });
    document.body.removeEventListener("keydown", seen);
    expect(seen).not.toHaveBeenCalled();
    expect(session.slide.elements.some((e) => e.type === "shape")).toBe(true);
  });
});

describe("a window too narrow for the groups", () => {
  /** jsdom has no layout: gives the row a width, its tools 850 pixels with their words and 450 as icons, and each group 150, and answers something to tell the bar when the width changes. */
  function withLayout() {
    const state = { client: 1000 };
    const watchers: (() => void)[] = [];
    const proto = HTMLElement.prototype;
    const saved = { client: Object.getOwnPropertyDescriptor(proto, "clientWidth"), offset: Object.getOwnPropertyDescriptor(proto, "offsetWidth") };
    Object.defineProperty(proto, "scrollWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest<HTMLElement>(".ks-toolbar")?.dataset.room === "words" ? 850 : 450;
      },
    });
    Object.defineProperty(proto, "clientWidth", { configurable: true, get: () => state.client });
    Object.defineProperty(proto, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.group ? 150 : 30;
      },
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          watchers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    return {
      state,
      resize: (client: number) => {
        state.client = client;
        return act(async () => watchers.forEach((watch) => watch()));
      },
      restore() {
        vi.unstubAllGlobals();
        if (saved.client) Object.defineProperty(proto, "clientWidth", saved.client);
        else Reflect.deleteProperty(proto, "clientWidth");
        if (saved.offset) Object.defineProperty(proto, "offsetWidth", saved.offset);
        else Reflect.deleteProperty(proto, "offsetWidth");
        Reflect.deleteProperty(proto, "scrollWidth");
      },
    };
  }

  it("gives up the words first, and then has all but the first tools in More", async () => {
    const layout = withLayout();
    try {
      await setup();
      const bar = screen.getByRole("toolbar");
      await layout.resize(1200);
      expect(bar.dataset.room).toBe("words");
      await layout.resize(800);
      expect(bar.dataset.room).toBe("icons");
      expect(barNames()).toEqual(ROW);
      // They come back the moment there is room for all of them.
      await layout.resize(895);
      expect(bar.dataset.room).toBe("icons");
      await layout.resize(896);
      expect(bar.dataset.room).toBe("words");
      await layout.resize(400);
      expect(barNames()).toEqual(["Undo", "Redo", "Text box", "Picture", "Shape", "More to insert", "Layout", "Theme", "Design ideas", "Format options"]);
      click(button("More to insert"));
      click(row(/^Data/));
      expect(row(/^Table/)).toBeTruthy();
    } finally {
      layout.restore();
    }
  });

  it("keeps the first groups and the format options in the bar however narrow it is, and goes from the last group first", async () => {
    const layout = withLayout();
    try {
      const { session } = await setup(true);
      act(() => {
        const [id] = session.elements.insert([textBox({ x: 40, y: 40, w: 300, h: 60 }, "Words")]) as [string];
        session.select([id]);
      });
      // History, font, text style, paragraph, shape style and arrange: six groups of 150.
      await layout.resize(610);
      // Room for 610 - 16 - 30 = 564 minus the more button: three groups.
      expect(screen.queryByRole("button", { name: "Animate" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Fill colour" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Align" })).toBeNull();
      expect(button("Bold")).toBeTruthy();
      expect(button("Font")).toBeTruthy();
      await layout.resize(100);
      expect(button(/^Undo/)).toBeTruthy();
      expect(button("Font")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Bold" })).toBeNull();
      expect(button("Format options")).toBeTruthy();
    } finally {
      layout.restore();
    }
  });
});
