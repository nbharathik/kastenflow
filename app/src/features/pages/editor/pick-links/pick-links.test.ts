// Picking links that stand on lines of their own: which lines are such links,
// how they are ticked, and that nothing of it reaches the page's file.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { refreshMentions } from "../blocks/wikilink-view";
import type { LinkProvider } from "../links";
import { rangeBetween } from "../menus/block-range";
import { pickLines } from "./lines";
import { onPickAsk, pickedLines, tickOnly, viewFromBlocks } from "./plugin";

const titles = ["A", "B", "C", "D"];
type Select = Parameters<NonNullable<LinkProvider["openMenu"]>>[2];
/** What the menu of the last right-click offers. */
let select: Select;
const links: LinkProvider = {
  pages: () => titles.map((title) => ({ title, path: `library/${title}.md` })),
  open: vi.fn(),
  create: vi.fn(),
  openMenu: (_event, _path, offered) => {
    select = offered;
    return true;
  },
};
const editor = useTestEditor({ links });

const link = (name: string) => [...editor.view.dom.querySelectorAll<HTMLElement>(".kasten-mention")].find((el) => el.dataset.wikiLink === name)!;
const down = (el: Element, init: MouseEventInit = {}) => el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, ...init }));
const icon = (name: string) => link(name).querySelector(".kasten-mention-icon")!;
/** What a right-click on a link offers for picking. */
const menuOf = (name: string): Select => {
  select = undefined;
  link(name).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  return select;
};
const picked = () => pickedLines(editor.view.state).map((line) => line.value);
const checked = () => [...editor.view.dom.querySelectorAll('[role="checkbox"][aria-checked="true"].kasten-mention')].map((el) => (el as HTMLElement).dataset.wikiLink);
const selectAll = () => editor.view.dispatch(editor.view.state.tr.setSelection(rangeBetween(editor.doc, 0, editor.doc.content.size - editor.doc.lastChild!.nodeSize)!));

const LINKS = "[[A]]\n\n[[B]]\n\n[[C]]\n\n[[D]]\n";

beforeEach(() => vi.mocked(links.open).mockClear());

describe("the lines that can be picked", () => {
  it("are links alone on a line, in columns, toggles and callouts too, and items that start with one", () => {
    editor.open(
      "[[A]]\n\nSee [[B]]\n\n[[B]] and more\n\n![[C]]\n\n<!-- columns -->\n\n[[C]]\n\n<!-- column -->\n\n[[D]]\n\n<!-- /columns -->\n\n<details>\n<summary>More</summary>\n\n[[A#Part|here]]\n\n</details>\n\n- [[B]]\n- [[C]] words\n- see [[D]]\n\n> [[A]]\n",
    );
    expect(pickLines(editor.doc).map((l) => [l.value, l.words?.textContent ?? null])).toEqual([
      ["A", null],
      ["C", null],
      ["D", null],
      ["A#Part|here", null],
      ["B", null],
      ["C", " words"],
    ]);
  });

  it("leave out what a view could not keep: a to-do, and an item with more in it", () => {
    editor.open("- [ ] [[A]]\n- [[B]]\n  - [[C]]\n");
    expect(pickLines(editor.doc).map((l) => l.value)).toEqual(["C"]);
  });
});

describe("ticking", () => {
  it("leaves a link its role and its name each time the page looks at its links again", () => {
    editor.open(LINKS);
    const says = () => [link("A").getAttribute("role"), link("A").getAttribute("aria-label")];
    expect(says()).toEqual(["link", "A"]);
    refreshMentions();
    refreshMentions();
    expect(says()).toEqual(["link", "A"]);
    menuOf("A")!.run();
    expect(says()).toEqual(["checkbox", "A"]);
  });

  it("leaves a link as it is under the pointer, and as a selected block: its icon opens the page", () => {
    editor.open(LINKS);
    const before = link("A").outerHTML;
    vi.useFakeTimers();
    link("A").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    vi.advanceTimersByTime(5000);
    vi.useRealTimers();
    expect(link("A").outerHTML).toBe(before);
    editor.view.dispatch(editor.view.state.tr.setSelection(rangeBetween(editor.doc, 0, 0)!));
    down(icon("A"));
    expect(links.open).toHaveBeenCalledTimes(1);
    expect(picked()).toEqual([]);
  });

  it("starts with Select in a link's menu; then a click ticks, Shift+click a run, and Escape lets go", () => {
    editor.open(LINKS);
    down(link("B"));
    expect(links.open).toHaveBeenCalledTimes(1);
    expect(menuOf("A")).toMatchObject({ picked: false });
    menuOf("A")!.run();
    expect(menuOf("A")).toMatchObject({ picked: true });
    expect(picked()).toEqual(["A"]);
    down(link("C"), { shiftKey: true });
    expect(checked()).toEqual(["A", "B", "C"]);
    down(link("B"));
    expect(checked()).toEqual(["A", "C"]);
    down(link("D"), { ctrlKey: true });
    expect(links.open).toHaveBeenCalledTimes(2);
    expect(links.open).toHaveBeenLastCalledWith("library/D.md", "tab");
    editor.press("Escape");
    expect(picked()).toEqual([]);
    expect(editor.view.dom.querySelector('.kasten-mention[role="checkbox"]')).toBeNull();
    expect(link("A").getAttribute("role")).toBe("link");
    expect(editor.save()).toBe(LINKS);
  });

  it("is not offered for a link that is only part of its line", () => {
    editor.open("See [[A]] first\n\n[[B]]\n");
    expect(menuOf("A")).toBeUndefined();
    const offered = menuOf("B")!;
    editor.view.dispatch(editor.view.state.tr.insertText("Now ", editor.doc.child(0).nodeSize + 1));
    offered.run();
    expect(picked()).toEqual([]);
  });

  it("goes along with edits, and lets go of a link that is gone or gets words beside it", () => {
    editor.open(LINKS);
    tickOnly(editor.view, pickLines(editor.doc).slice(1));
    const first = pickLines(editor.doc)[0]!;
    editor.view.dispatch(editor.view.state.tr.insert(0, editor.view.state.schema.nodes.paragraph!.create()));
    expect(picked()).toEqual(["B", "C", "D"]);
    const c = pickLines(editor.doc)[2]!;
    editor.view.dispatch(editor.view.state.tr.insertText(" words", c.pos + 1));
    expect(picked()).toEqual(["B", "D"]);
    const b = pickLines(editor.doc)[1]!;
    editor.view.dispatch(editor.view.state.tr.delete(b.from, b.to));
    expect(picked()).toEqual(["D"]);
    expect(first.value).toBe("A");
  });
});

describe("blocks selected", () => {
  it("count as picked when they are links and nothing else", () => {
    editor.open(LINKS);
    selectAll();
    expect(picked()).toEqual(titles);
    editor.open("[[A]]\n\n[[B]] and words\n\n[[C]]\n");
    selectAll();
    expect(picked()).toEqual([]);
  });

  it("offer the view in the block menu, one block too, and Ctrl+K asks the bar", () => {
    editor.open(LINKS);
    const ask = vi.fn();
    onPickAsk(editor.view, ask);
    viewFromBlocks(editor.view, 0, false)!();
    expect(ask.mock.calls[0]![0]).toBe("view");
    expect(ask.mock.calls[0]![1]).toHaveLength(1);
    selectAll();
    editor.press("k", { ctrlKey: true });
    expect(ask.mock.calls[1]![0]).toBe("all");
    expect(ask.mock.calls[1]![1]).toHaveLength(4);
    onPickAsk(editor.view, null);
    editor.open("Words\n");
    expect(viewFromBlocks(editor.view, 0, false)).toBeNull();
  });

  it("are ticked one by one with X", () => {
    editor.open(LINKS);
    editor.view.dispatch(editor.view.state.tr.setSelection(rangeBetween(editor.doc, 0, 0)!));
    editor.press("x");
    editor.press("ArrowDown");
    editor.press("ArrowDown");
    editor.press(" ", { ctrlKey: true });
    expect(picked()).toEqual(["A", "C"]);
    expect(editor.save()).toBe(LINKS);
  });
});
