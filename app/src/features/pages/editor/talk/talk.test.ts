// The comments of a talk: never seen, never changed by a save, and always with
// the block they are for.

import { redo, undo } from "@milkdown/kit/prose/history";
import { NodeSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { selectBlocks } from "../menus/block-range";
import { moveBlock, stepBlockSelection, extendBlockSelection } from "../menus/block-nav";
import { deleteBlock, duplicateBlock } from "../menus/block-ops";
import { turnBlocks } from "../menus/block-menu";
import { moveBlockTo } from "../menus/move-block";
import { deleteBlocks, duplicateBlocks, groupIntoToggle } from "../menus/range-ops";
import { copiedText } from "../clipboard/copy";
import { setTalk, talkEditorOf } from "./api";
import { MANY, talkKey } from "./key";
import { isTalkComment } from "./model";

const editor = useTestEditor();
const crlf = (text: string) => text.replace(/\n/g, "\r\n");
const long = (text: string) => text.split(" ").length > 5;
const api = () => talkEditorOf(editor.view.dom)!;
const on = () => setTalk(editor.view, true, long);

/** Where the block of the page that holds `text` starts. */
function blockOf(text: string): number {
  let at = -1;
  editor.doc.forEach((node, offset) => {
    if (at < 0 && node.textContent.includes(text)) at = offset;
  });
  if (at < 0) throw new Error(`no block with "${text}"`);
  return at;
}
const nodeAt = (pos: number) => editor.doc.nodeAt(pos)!;
const pick = (text: string) => editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, blockOf(text))));
const range = (a: string, b: string) => {
  const [from, last] = [blockOf(a), blockOf(b)];
  const to = last + nodeAt(last).nodeSize;
  return { from, to, count: editor.doc.resolve(to).index() - editor.doc.resolve(from).index() };
};
const move = (text: string, to: number) => editor.view.dispatch(moveBlockTo(editor.view.state, { pos: blockOf(text), node: nodeAt(blockOf(text)) }, to)!);
/** The marks that are drawn, by what they say and the block they stand before. */
const marks = () => [...editor.view.dom.querySelectorAll<HTMLElement>(".kasten-talk-mark")].map((m) => `${m.classList.contains("is-said") ? "said" : "shown"}: ${m.nextElementSibling?.textContent}`);
const inComment = () => editor.view.state.selection.$head.depth > 0 && isTalkComment(editor.view.state.selection.$head.node(1));

const PAGE = `<!-- look: picture-right -->

Opening words.

## First

<!-- look: steps, plain -->

One.

<!-- say -->

Two.

<!-- Show -->
Three hard
wrapped, *starred* line.

* list

## Second

Last.
`;

describe("saving", () => {
  it("keeps a page with comments as it is, in either line ending", () => {
    for (const text of [PAGE, crlf(PAGE)]) expect(editor.open(text).save()).toBe(text);
  });

  it("changes only the line that was typed in, wherever that is", () => {
    for (const text of [PAGE, crlf(PAGE)]) {
      for (const word of ["Opening", "First", "One", "Two", "Three", "list", "Last"]) {
        editor.open(text).caret(word).type("x");
        // A block that was changed has an empty line above it, as everywhere.
        const wanted = text.replace(word, `x${word}`).replace(/(<!-- Show -->)(\r?\n)(?=xThree)/, "$1$2$2");
        expect(editor.save(), word).toBe(wanted);
      }
    }
  });

  it("draws the comments hidden, and leaves other comments alone", () => {
    editor.open(`${PAGE}\n<!-- a note -->\n`);
    expect(editor.view.dom.querySelectorAll(".kasten-talk-comment")).toHaveLength(4);
  });

  it("keeps nothing drawn on a page without comments", () => {
    editor.open("One\n\nTwo\n").caret("Two").type("x");
    expect(talkKey.getState(editor.view.state)!.drawn.find()).toEqual([]);
  });
});

describe("the caret", () => {
  it("goes on past a comment in the direction it travels", () => {
    editor.open(PAGE).caret("One");
    const inside = blockOf("First") + nodeAt(blockOf("First")).nodeSize + 1;
    const to = (pos: number) => editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.near(editor.doc.resolve(pos))));
    to(inside);
    expect(editor.view.state.selection.$from.parent.textContent).toBe("First");
    to(inside);
    expect(editor.view.state.selection.$from.parent.textContent).toBe("One.");
  });

  it("has a place to write on a page of comments alone, which stays as it is", () => {
    editor.open("<!-- look: steps -->\n");
    expect(inComment()).toBe(false);
    expect(editor.save()).toBe("<!-- look: steps -->\n");
    expect(editor.type("a").save()).toBe("<!-- look: steps -->\n\na\n");
  });

  it("steps over them with blocks picked", () => {
    editor.open(PAGE);
    pick("One.");
    editor.run(stepBlockSelection(1));
    expect((editor.view.state.selection as NodeSelection).node.textContent).toBe("Two.");
    editor.run(stepBlockSelection(-1));
    expect((editor.view.state.selection as NodeSelection).node.textContent).toBe("One.");
    editor.run(extendBlockSelection(1));
    expect(editor.view.state.selection.to).toBe(blockOf("Two.") + nodeAt(blockOf("Two.")).nodeSize);
    editor.run(extendBlockSelection(-1));
    expect((editor.view.state.selection as NodeSelection).node.textContent).toBe("One.");
  });
});

describe("Backspace, Delete and Enter beside a comment", () => {
  const SAID = "One.\n\n<!-- say -->\n\nTwo *words*.\n";

  it("Backspace takes the comment and joins the words, in one step", () => {
    editor.open(SAID).caret("Two").press("Backspace");
    expect(editor.save()).toBe("One.Two *words*.\n");
    editor.run(undo);
    expect(editor.save()).toBe(SAID);
    editor.run(redo);
    expect(editor.save()).toBe("One.Two *words*.\n");
  });

  it("Delete does the same from above", () => {
    editor.open(SAID).caret("One.", true).press("Delete");
    expect(editor.save()).toBe("One.Two *words*.\n");
    editor.run(undo);
    expect(editor.save()).toBe(SAID);
  });

  it("keeps the look of a heading that a line is joined to", () => {
    const text = "## Head\n\n<!-- look: steps -->\n\nLine\n\nEnd\n";
    for (const key of ["Backspace", "Delete"]) {
      editor.open(text);
      if (key === "Delete") editor.caret("Head", true);
      else editor.caret("Line");
      editor.press(key);
      expect(editor.save(), key).toBe("## HeadLine\n\n<!-- look: steps -->\n\nEnd\n");
      editor.run(undo);
      expect(editor.save(), key).toBe(text);
    }
  });

  it("puts a look back when the key did nothing", () => {
    vi.useFakeTimers();
    editor.open("<!-- look: steps -->\n\nLine\n").caret("Line").press("Backspace");
    vi.runAllTimers();
    vi.useRealTimers();
    expect(editor.save()).toBe("<!-- look: steps -->\n\nLine\n");
  });

  it("never loses a word before or after lists, quotes, tables, code and pictures", () => {
    const words = (text: string) => text.replace(/<!--.*?-->|[^a-z]/g, "");
    for (const block of ["- item\n- more", "> quote", "| a | b |\n|---|---|\n| c | d |", "```\ncode\nlines\n```", "$$\nx\n$$", "---", "### small"]) {
      for (const comment of ["<!-- say -->", "<!-- look: steps -->"]) {
        const below = `## head\n\n${comment}\n\n${block}\n\nend\n`;
        editor.open(below).caret("head", true).press("Delete");
        expect(words(editor.save()), `Delete before ${block}`).toBe(words(below));
        const above = `${block}\n\n${comment}\n\nline\n`;
        editor.open(above).caret("line").press("Backspace");
        expect(words(editor.save()), `Backspace after ${block}`).toBe(words(above));
      }
    }
  });

  it("leaves a comment at the end of the page alone", () => {
    editor.open("End\n\n<!-- say -->\n").caret("End", true).press("Delete");
    expect(editor.save()).toBe("End\n\n<!-- say -->\n");
  });

  it("Enter keeps a look under its heading and a say above its words", () => {
    editor.open("## Head\n\n<!-- look: steps -->\n\nLine\n").caret("Head", true).press("Enter").type("new");
    expect(editor.save()).toBe("## Head\n\n<!-- look: steps -->\n\nnew\n\nLine\n");
    editor.run(undo);
    expect(editor.save()).toBe("## Head\n\n<!-- look: steps -->\n\nLine\n");
    editor.open(SAID).caret("Two").press("Enter");
    expect(editor.save()).toBe(SAID);
    expect(editor.types()).toHaveLength(4);
    expect(nodeAt(blockOf("Two") - 3).firstChild?.type.name).toBe("html");
  });

  it("deletes picked blocks with their comments", () => {
    for (const key of ["Backspace", "Delete"]) {
      editor.open(`${SAID}\nEnd\n`);
      pick("Two");
      editor.press(key);
      expect(editor.save(), key).toBe("One.\n\nEnd\n");
      editor.run(undo);
      expect(editor.save(), key).toBe(`${SAID}\nEnd\n`);
    }
  });
});

describe("moving, copying and removing blocks", () => {
  const TEXT = "## A\n\n<!-- look: steps -->\n\nOne\n\n<!-- say -->\nTwo\n\n## B\n\nThree\n";

  it("moves a said block with its comment, and undo gives the text back", () => {
    editor.open(TEXT);
    move("Two", editor.doc.content.size);
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nOne\n\n## B\n\nThree\n\n<!-- say -->\nTwo\n");
    editor.run(undo);
    expect(editor.save()).toBe(TEXT);
  });

  it("moves a heading with its look", () => {
    editor.open(TEXT);
    move("A", editor.doc.content.size);
    expect(editor.save()).toBe("One\n\n<!-- say -->\nTwo\n\n## B\n\nThree\n\n## A\n\n<!-- look: steps -->\n");
  });

  it("lands beside a comment, never between it and its block", () => {
    editor.open(TEXT);
    move("Three", blockOf("Two"));
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nOne\n\nThree\n\n<!-- say -->\nTwo\n\n## B\n");
    editor.open(TEXT);
    move("Three", blockOf("A") + nodeAt(blockOf("A")).nodeSize);
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nThree\n\nOne\n\n<!-- say -->\nTwo\n\n## B\n");
  });

  it("moves with the keys, a block at a time", () => {
    editor.open(TEXT).caret("Two").run(moveBlock(-1));
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\n<!-- say -->\nTwo\n\nOne\n\n## B\n\nThree\n");
    expect(editor.view.state.selection.$head.parent.textContent).toBe("Two");
    editor.run(moveBlock(-1));
    expect(editor.save()).toBe("<!-- say -->\nTwo\n\n## A\n\n<!-- look: steps -->\n\nOne\n\n## B\n\nThree\n");
    editor.run(moveBlock(1));
    editor.run(moveBlock(1));
    expect(editor.save()).toBe(TEXT);
  });

  it("leaves the comment behind in a toggle, where it would show", () => {
    editor.open("<!-- say -->\n\nTwo\n\n<details>\n<summary>T</summary>\n\nIn\n\n</details>\n");
    let inside = -1;
    editor.doc.descendants((node, pos) => {
      if (node.type.name === "paragraph" && node.textContent === "In") inside = pos;
    });
    move("Two", inside);
    expect(editor.save()).not.toContain("say");
    expect(editor.save()).toContain("Two");
  });

  it("duplicates and deletes with the comments", () => {
    editor.open(TEXT).run(duplicateBlock(blockOf("Two")));
    expect(editor.save()).toBe(TEXT.replace("Two\n", "Two\n\n<!-- say -->\n\nTwo\n"));
    editor.open(TEXT).run(duplicateBlocks(range("A", "One")));
    expect(editor.save()).toBe(TEXT.replace("One\n", "One\n\n## A\n\n<!-- look: steps -->\n\nOne\n"));
    editor.open(TEXT).run(deleteBlock(blockOf("Two")));
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nOne\n\n## B\n\nThree\n");
    editor.open(TEXT).run(deleteBlock(blockOf("A")));
    expect(editor.save()).toBe("One\n\n<!-- say -->\nTwo\n\n## B\n\nThree\n");
    editor.open(TEXT).run(deleteBlocks(range("Two", "Three")));
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nOne\n");
  });

  it("turns blocks without making words of a comment", () => {
    editor.open(TEXT);
    turnBlocks(editor.view, range("One", "Two"), "bullet");
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\n- One\n- Two\n\n## B\n\nThree\n");
    editor.open(TEXT);
    turnBlocks(editor.view, range("One", "Two"), "h3");
    expect(editor.save()).toContain("### One\n\n<!-- say -->\n\n### Two");
    editor.open(TEXT).run(groupIntoToggle(range("One", "Two")));
    expect(editor.save()).not.toContain("say");
  });

  it("copies and cuts a picked block with its comment", () => {
    editor.open(TEXT);
    pick("Two");
    const { slice, dom } = editor.view.serializeForClipboard(editor.view.state.selection.content());
    expect(copiedText(editor.ctx, slice)).toBe("<!-- say -->\n\nTwo");
    expect(dom.textContent).toBe("Two");
    const html = dom.innerHTML;
    const data = new Map<string, string>();
    const clipboardData = { clearData() {}, setData: (type: string, value: string) => void data.set(type, value), getData: (type: string) => data.get(type) ?? "", files: [], items: [], types: [] };
    const cut = new Event("cut", { bubbles: true, cancelable: true });
    Object.defineProperty(cut, "clipboardData", { value: clipboardData });
    editor.view.dom.dispatchEvent(cut);
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nOne\n\n## B\n\nThree\n");
    editor.caret("Three", true).press("Enter");
    editor.view.pasteHTML(html, new Event("paste") as ClipboardEvent);
    expect(editor.save()).toBe("## A\n\n<!-- look: steps -->\n\nOne\n\n## B\n\nThree\n\n<!-- say -->\nTwo\n");
  });
});

describe("the marks of a talk", () => {
  const TEXT = "## A\n\nShort line\n\nThis one is a longer sentence that is said.\n\n<!-- say -->\n\n- a list\n\n<!-- show -->\n\nThis one is a longer sentence that is shown.\n";

  it("stand beside what is said, and what is shown with the caret in it", () => {
    editor.open(TEXT);
    expect(marks()).toEqual([]);
    on();
    editor.caret("A");
    expect(marks()).toEqual(["said: This one is a longer sentence that is said.", "said: a list"]);
    editor.caret("Short");
    expect(marks()[0]).toBe("shown: Short line");
    const mark = editor.view.dom.querySelector(".kasten-talk-mark.is-said")!;
    expect(mark.tagName).toBe("BUTTON");
    expect(mark.getAttribute("aria-label")).toBe("Said, not shown. Show it on the slide");
    setTalk(editor.view.dom.parentElement!, false, null);
    expect(marks()).toEqual([]);
    expect(editor.save()).toBe(TEXT);
  });

  it("follow the words as they are typed", () => {
    editor.open("one two\n");
    on();
    editor.caret("two", true).type(" three four five");
    expect(marks()).toEqual(["shown: one two three four five"]);
    editor.type(" six");
    expect(marks()).toEqual(["said: one two three four five six"]);
  });

  it("flip with a press: a comment only where the rule says otherwise, one step, the caret where it was", () => {
    editor.open(TEXT);
    on();
    editor.caret("longer sentence that is said");
    const press = () => editor.view.dom.querySelector<HTMLElement>(".kasten-talk-mark")!.click();
    press();
    expect(editor.save()).toBe(TEXT.replace("This one is a longer sentence that is said.", "<!-- show -->\n\nThis one is a longer sentence that is said."));
    expect(editor.view.state.selection.$head.parentOffset).toBe("This one is a ".length);
    press();
    expect(editor.save()).toBe(TEXT);
    press();
    editor.run(undo);
    expect(editor.save()).toBe(TEXT);
  });

  it("flip with the key, all the blocks selected at once", () => {
    editor.open(TEXT);
    on();
    editor.caret("a list").press("M", { ctrlKey: true, shiftKey: true });
    expect(editor.save()).toBe(TEXT.replace("<!-- say -->\n\n", ""));
    editor.open(TEXT);
    const { from, to } = range("Short", "longer sentence that is said");
    editor.view.dispatch(editor.view.state.tr.setSelection(selectBlocks(editor.doc, from, to)!));
    expect(api().toggle()).toBe(true);
    expect(editor.save()).toBe(TEXT.replace("Short line", "<!-- say -->\n\nShort line"));
  });

  it("flip a comment that stands right above its block, and undo gives the bytes back", () => {
    for (const text of ["Intro\n\n<!-- say -->\nShort\nwrapped\n\nEnd\n", crlf("Intro\n\n<!-- say -->\nShort\nwrapped\n\nEnd\n")]) {
      editor.open(text);
      on();
      editor.caret("Short");
      expect(api().toggle()).toBe(true);
      const eol = text.includes("\r\n") ? "\r\n" : "\n";
      expect(editor.save()).toBe(["Intro", "", "Short", "wrapped", "", "End", ""].join(eol));
      editor.run(undo);
      expect(editor.save()).toBe(text);
    }
  });

  it("do nothing on a page that is no talk, on a heading, or with nothing in the line", () => {
    editor.open(TEXT);
    setTalk(editor.view, false, null);
    editor.caret("Short");
    expect(api().toggle()).toBe(false);
    on();
    editor.caret("A");
    expect(api().toggle()).toBe(false);
  });

  it("are not made for every block of a very long page, and typing there stays quick", () => {
    editor.open(Array.from({ length: 6000 }, (_, i) => `Paragraph ${i} has quite enough words to be said.`).join("\n\n"));
    on();
    expect(editor.doc.childCount).toBeGreaterThan(MANY);
    expect(marks().length).toBeLessThan(MANY);
    editor.caret("Paragraph 3000");
    const { state } = editor.view;
    const from = performance.now();
    let next = state;
    for (let i = 0; i < 50; i++) next = next.apply(next.tr.insertText("x"));
    expect((performance.now() - from) / 50).toBeLessThan(50);
  });
});

describe("what the slides ask", () => {
  const TEXT = "Intro\n\n# Part\n\n## A\n\nOne\n\n<!-- say -->\n\n- x\n- y\n\nTwo\n\n### Small\n\n## B\n";

  it("says where the caret is, and when it comes elsewhere", () => {
    editor.open(TEXT);
    const at = (text: string) => (editor.caret(text), api().spot());
    expect(at("Intro")).toEqual({ section: 0, block: 0 });
    expect(at("Part")).toEqual({ section: 1, block: 0 });
    expect(at("One")).toEqual({ section: 2, block: 0 });
    expect(at("y")).toEqual({ section: 2, block: 1 });
    expect(at("Two")).toEqual({ section: 2, block: 2 });
    expect(at("Small")).toEqual({ section: 2, block: 3 });
    const spots = vi.fn();
    const edits = vi.fn();
    const stop = [api().onSpot(spots), api().onEdit(edits)];
    editor.caret("Small", true).type("er");
    expect(spots).not.toHaveBeenCalled();
    expect(edits).toHaveBeenCalledTimes(2);
    editor.caret("B");
    expect(spots.mock.calls).toEqual([[{ section: 3, block: 0 }]]);
    stop.forEach((s) => s());
    editor.caret("One").type("z");
    expect(edits).toHaveBeenCalledTimes(2);
  });

  it("goes to a section and to a block of it", () => {
    editor.open(TEXT);
    const { view } = editor;
    api().goTo(2);
    expect(view.state.selection.$head.parent.textContent).toBe("A");
    expect(view.state.selection.$head.parentOffset).toBe(1);
    api().goTo(2, 1);
    expect(api().spot()).toEqual({ section: 2, block: 1 });
    api().goTo(0);
    expect(view.state.selection.$head.parent.textContent).toBe("Intro");
    api().goTo(9);
    expect(view.state.selection.$head.parent.textContent).toBe("Intro");
  });

  it("keeps, changes and removes a look, each as one step", () => {
    editor.open(TEXT);
    api().setLook(2, "steps");
    expect(editor.save()).toBe(TEXT.replace("## A\n", "## A\n\n<!-- look: steps -->\n"));
    api().setLook(2, "plain", 2);
    expect(editor.save()).toContain("<!-- look: steps, auto, plain -->");
    api().setLook(2, null, 2);
    expect(editor.save()).toContain("<!-- look: steps -->");
    api().setLook(2, null);
    expect(editor.save()).toBe(TEXT);
    editor.run(undo);
    expect(editor.save()).toContain("<!-- look: steps -->");
    editor.open(TEXT);
    api().setLook(0, "quote");
    expect(editor.save()).toBe(`<!-- look: quote -->\n\n${TEXT}`);
    editor.run(undo);
    expect(editor.save()).toBe(TEXT);
  });
});
