// Widgets in the page editor: a fence with the word `widget` is one block that
// the window draws, its bytes stay as they were until it changes, a change
// writes only the block, and quick changes are one step for Undo.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createKastenCrepe } from "../crepe";
import type { LinkProvider, MountedWidget, WidgetSpec } from "../links";
import { openNote, type OpenNote } from "../session";
import { GATHER_MS, writeWidget } from "./change";
import { insertWidget } from "./insert";

let crepe: Crepe | undefined;
let root: HTMLElement | undefined;
/** What the window was last told to draw, for each widget. */
let shown: WidgetSpec[] = [];

afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
  shown = [];
});

const links: LinkProvider = {
  pages: () => [],
  open: vi.fn(),
  mountWidget: (host, spec): MountedWidget => {
    const at = shown.push(spec) - 1;
    host.innerHTML = "<button>+</button><p>words</p>";
    return { show: (next) => void (shown[at] = next), unmount: () => {} };
  },
};

async function open(body: string): Promise<OpenNote> {
  root = document.createElement("div");
  root.className = "kasten-page-editor";
  document.body.append(root);
  crepe = await createKastenCrepe(root, { links });
  return openNote(crepe, body);
}

const view = () => crepe!.editor.ctx.get(editorViewCtx);
const place = () => {
  let found = -1;
  view().state.doc.descendants((node, pos) => void (node.type.name === "widget" && found < 0 && (found = pos)));
  return found;
};

const PAGE = "Before *it*.\n\n```widget\ncounter: Water\nvalue: 3\nodd: kept  \n```\n\n* after\n";

describe("a widget in the page", () => {
  it("is drawn by the window from its lines, and saved as it was", async () => {
    const note = await open(PAGE);
    expect(shown).toHaveLength(1);
    expect(shown[0]!.source).toBe("counter: Water\nvalue: 3\nodd: kept  ");
    expect(note.save()).toBe(PAGE);
  });

  it("writes a new value into its block and leaves every other byte", async () => {
    const note = await open(PAGE);
    shown[0]!.write(shown[0]!.source.replace("3", "4"));
    expect(note.save()).toBe(PAGE.replace("value: 3", "value: 4"));
    expect(shown[0]!.source).toContain("value: 4");
    expect(undo(view().state, view().dispatch)).toBe(true);
    expect(note.save()).toBe(PAGE);
  });

  it("keeps Windows line ends when it changes", async () => {
    const body = PAGE.replaceAll("\n", "\r\n");
    const note = await open(body);
    shown[0]!.write(shown[0]!.source.replace("3", "4"));
    expect(note.save()).toBe(body.replace("value: 3", "value: 4"));
  });

  it("joins quick changes into one step, and starts another after a pause or another change", async () => {
    const note = await open(PAGE);
    const start = 1_000_000;
    const count = (n: number, at: number) => writeWidget(view(), place(), `counter: Water\nvalue: ${n}\nodd: kept  `, true, at);
    for (let n = 4; n <= 13; n++) count(n, start + (n - 4) * 900);
    count(14, start + 9 * 900 + GATHER_MS);
    undo(view().state, view().dispatch);
    expect(note.save()).toContain("value: 13");
    undo(view().state, view().dispatch);
    expect(note.save()).toBe(PAGE);
  });

  it("does not join a change that came after something else was typed", async () => {
    const note = await open(PAGE);
    writeWidget(view(), place(), "counter: Water\nvalue: 4", true, 1000);
    view().dispatch(view().state.tr.insertText("X", 1));
    writeWidget(view(), place(), "counter: Water\nvalue: 5", true, 1100);
    undo(view().state, view().dispatch);
    expect(note.save()).toContain("value: 4");
    expect(note.save()).toContain("XBefore");
  });

  it("opens its settings on a press beside its controls, and not on one on them", async () => {
    await open(PAGE);
    root!.querySelector(".kasten-widget-block button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(shown[0]!.open).toBeUndefined();
    root!.querySelector(".kasten-widget-block p")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(shown[0]!.open).toBe("settings");
  });

  it("is not dragged away by a press on a control in it, also when it is picked", async () => {
    await open(PAGE);
    view().dispatch(view().state.tr.setSelection(NodeSelection.create(view().state.doc, place())));
    const block = root!.querySelector<HTMLElement>(".kasten-widget-block")!;
    const press = (on: string) => block.querySelector(on)!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    press("button");
    expect(block.draggable).toBe(false);
    press("p");
    expect(block.draggable).toBe(true);
  });

  it("goes in place of the empty line, with a line under it, and opens what it is told", async () => {
    const note = await open("One\n");
    const end = view().state.doc.content.size;
    view().dispatch(view().state.tr.insert(end, view().state.schema.nodes.paragraph!.create()));
    view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, end + 1)));
    insertWidget("clock", "settings")(view().state, view().dispatch, view());
    expect(note.save()).toBe("One\n\n```widget\nclock\n```\n");
    expect(shown[0]!.open).toBe("settings");
    expect(view().state.selection).toBeInstanceOf(NodeSelection);
    expect(view().state.doc.lastChild!.type.name).toBe("paragraph");
  });

  it("does not split a list or a title it is put in", async () => {
    const note = await open("- one\n- two\n");
    view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, 4)));
    insertWidget("clock")(view().state, view().dispatch, view());
    // It belongs to the item the caret was in, as an image or a code block does.
    expect(note.save()).toBe("- one\n  ```widget\n  clock\n  ```\n- two\n");
  });

  it("is taken out by its own Delete, and Undo brings it back byte for byte", async () => {
    const note = await open(PAGE);
    shown[0]!.remove();
    expect(note.save()).not.toContain("widget");
    undo(view().state, view().dispatch);
    expect(note.save()).toBe(PAGE);
  });
});
