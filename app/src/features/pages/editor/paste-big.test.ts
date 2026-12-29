// A large paste goes into a page a part at a time. It gives the same page as a
// short one does, one undo takes all of it back, and a page that is saved or
// left while it still goes in has every word of it.

import { parserCtx, serializerCtx } from "@milkdown/kit/core";
import { redo, undo } from "@milkdown/kit/prose/history";
import type { Node } from "@milkdown/kit/prose/model";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../test/editor";
import { BIG_PASTE_CHARS, bigPasteBusy, onBigPaste, spellAhead } from "./paste-big";

const editor = useTestEditor();
// jsdom has no ClipboardEvent, which the editor makes for a paste it is given as HTML.
beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.restoreAllMocks();
  // Another page: whatever still goes in ends.
  editor.open("");
});

function paste(data: Record<string, string>, files: unknown[] = []) {
  const event = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files, getData: (type: string) => data[type] ?? "" } });
  editor.view.dom.dispatchEvent(event);
  return event;
}
const turn = () => new Promise<void>((done) => setTimeout(done, 0));
const settled = () => vi.waitFor(() => expect(bigPasteBusy(editor.view)).toBe(false), { timeout: 50_000, interval: 5 });
/** Waits until a part has landed after the first; the paste is still going then. */
async function halfWay() {
  const { size } = editor.doc.content;
  await vi.waitFor(() => expect(editor.doc.content.size).toBeGreaterThan(size), { timeout: 50_000, interval: 1 });
  expect(bigPasteBusy(editor.view)).toBe(true);
}

/** Notes a little longer than what goes in at once, with every kind of block, as the app writes them. */
function notes(name = "Paragraph", size = BIG_PASTE_CHARS * 1.8): string {
  const blocks: string[] = [];
  let length = 0;
  for (let i = 0; length < size; i++) {
    const block =
      i % 9 === 1 ? `## Heading ${i}`
      : i % 9 === 2 ? `- One ${i}\n- Two\n  - Under two\n- Three`
      : i % 9 === 3 ? `\`\`\`js\nconst a = ${i};\n\nconst b = a;\n\`\`\``
      : i % 9 === 4 ? `- [ ] Open ${i}\n- [x] Done`
      : i % 9 === 5 ? `> Quoted ${i}\n>\n> twice`
      : i % 9 === 6 ? `<details><summary>Toggle ${i}</summary>\n\nInside it.\n\nMore of it.\n\n</details>`
      : i % 9 === 7 ? `1. First ${i}\n2. Second`
      : `${name} ${i} with **bold**, *slant*, \`code\` and [a link](https://example.com/${i}). ${"Words to fill the line. ".repeat(24).trim()}`;
    blocks.push(block);
    length += block.length + 2;
  }
  return `${blocks.join("\n\n")}\n`;
}

/** The document without what the editor adds to it (the ids of headings). */
const shape = (doc: Node) => JSON.stringify(doc.toJSON(), (key, value: unknown) => (key === "id" ? undefined : value));

describe("a long text", () => {
  it("is read as Markdown, as a short one is", async () => {
    const text = notes();
    const opened = shape(editor.open(text).doc);
    editor.open("");
    expect(paste({ "text/plain": text }).defaultPrevented).toBe(true);
    expect(bigPasteBusy(editor.view)).toBe(true);
    await settled();
    expect(shape(editor.doc)).toBe(opened);
    expect(editor.save()).toBe(text);
  });

  it("is pasted as its words alone with Ctrl+Shift+V, also when it has formatted text beside it", async () => {
    const text = Array.from({ length: 700 }, (_, i) => `# Not a heading ${i}\nand **not** bold, in the line below it`).join("\n\n");
    editor.open("");
    const { input } = editor.view as unknown as { input: { shiftKey: boolean } };
    input.shiftKey = true;
    paste({ "text/plain": text, "text/html": `<h1>${text}</h1>` });
    input.shiftKey = false;
    expect(bigPasteBusy(editor.view)).toBe(true);
    await settled();
    expect(new Set(editor.types())).toEqual(new Set(["paragraph"]));
    expect(editor.doc.childCount).toBe(700);
    expect(editor.doc.child(699).textBetween(0, editor.doc.child(699).content.size, "", "\n")).toBe("# Not a heading 699\nand **not** bold, in the line below it");
  });

  it("copied as rows of a spreadsheet becomes one table", async () => {
    const parser = editor.ctx.get(parserCtx);
    let read = 0;
    editor.ctx.set(parserCtx, (markdown) => ((read += markdown.length), parser(markdown)));
    editor.open("");
    editor.ctx.set(parserCtx, parser);
    paste({ "text/plain": Array.from({ length: 900 }, (_, i) => `Row ${i}\t${i * 7}\tSome words in a cell`).join("\n") });
    // It too goes in a part at a time.
    expect(bigPasteBusy(editor.view)).toBe(true);
    expect(editor.doc.child(0).childCount).toBeLessThan(300);
    await settled();
    // The empty line after a table is the editor's.
    expect(editor.types()).toEqual(["table", "paragraph"]);
    expect(editor.doc.child(0).childCount).toBe(900);
    expect(editor.doc.child(0).child(899).textContent).toBe("Row 8996293Some words in a cell");
    // What is written after it is saved without reading all of the table again.
    editor.type("After it");
    const lines = editor.save().trim().split("\n");
    expect(lines).toHaveLength(903);
    expect(lines.slice(-3)).toEqual(["| Row 899 | 6293 | Some words in a cell |", "", "After it"]);
    expect(read).toBeLessThan(3000);
    undo(editor.view.state, editor.view.dispatch);
    undo(editor.view.state, editor.view.dispatch);
    expect(editor.doc.textContent).toBe("");
  });

  it("joins the line it is pasted in, at both ends", async () => {
    const text = notes().trim();
    editor.open("Before. And after.\n\nThe end.\n").caret("Before.", true);
    paste({ "text/plain": `Start.\n\n${text}\n\nFinish.` });
    await settled();
    expect(editor.save()).toBe(`Before.Start.\n\n${text}\n\nFinish. And after.\n\nThe end.\n`);
    // The caret is after the last word pasted.
    const { $head } = editor.view.state.selection;
    expect($head.parent.textBetween(0, $head.parentOffset)).toBe("Finish.");
  });

  it("finds the addresses of links that stand at its end", async () => {
    const text = `Read [the guide][guide] first.\n\n${notes()}\nAnd [the guide][guide] again.\n\n[guide]: https://example.com/guide\n`;
    editor.open("");
    paste({ "text/plain": text });
    await settled();
    const links: string[] = [];
    editor.doc.descendants((node) => void (node.isText && node.text === "the guide" && links.push(String(node.marks.find((m) => m.type.name === "link")?.attrs.href))));
    expect(links).toEqual(["https://example.com/guide", "https://example.com/guide"]);
    expect(editor.save()).toBe(text);
  });

  it("keeps one long list one list", async () => {
    const items = Array.from({ length: 900 }, (_, i) => `- Item ${i} of a list that goes on`);
    editor.open("");
    paste({ "text/plain": `Before\n\n${items.join("\n")}\n\nAfter` });
    await settled();
    expect(editor.types()).toEqual(["paragraph", "bullet_list", "paragraph"]);
    expect(editor.doc.child(1).childCount).toBe(900);
    expect(editor.save()).toBe(`Before\n\n${items.join("\n")}\n\nAfter\n`);
  });

  it("with lines ended the Windows way reads the same, and is written with the line ends of the page", async () => {
    const text = notes().replace(/\n/g, "\r\n");
    editor.open("");
    paste({ "text/plain": text });
    await settled();
    expect(editor.save()).toBe(text.replace(/\r/g, ""));
    editor.open("One.\r\n\r\nTwo.\r\n").caret("One.", true);
    paste({ "text/plain": text });
    await settled();
    expect(editor.save().replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("has the page's line ends also between the blocks after a long list", async () => {
    // The part with the end of the list has the blocks after it too.
    const list = Array.from({ length: 900 }, (_, i) => `- Item ${i} of a list that goes on`).join("\n");
    const after = Array.from({ length: 120 }, (_, i) => `Paragraph ${i}. ${"Words to fill the line. ".repeat(8).trim()}`).join("\n\n");
    const text = `Before\n\n${list}\n\n${after}\n`.replace(/\n/g, "\r\n");
    editor.open("One.\r\n\r\nTwo.\r\n").caret("One.", true);
    paste({ "text/plain": text });
    await settled();
    expect(editor.save()).toBe(`One.${text}\r\nTwo.\r\n`);
  });

  it("goes in in one go when it is short, comes with files, or goes into code", () => {
    editor.open("Start.\n\n```js\nsource\n```\n").caret("Start.", true);
    paste({ "text/plain": "short" });
    paste({ "text/plain": notes() }, [{}]);
    expect(bigPasteBusy(editor.view)).toBe(false);
    editor.caret("source");
    paste({ "text/plain": notes() });
    expect(bigPasteBusy(editor.view)).toBe(false);
  });
});

describe("the page while it goes in", () => {
  it("leaves the caret where it is put meanwhile, and lands where it was pasted", async () => {
    const text = notes();
    editor.open("Start.\n\nEnd.\n").caret("Start.", true);
    paste({ "text/plain": `\n${text}` });
    await halfWay();
    editor.caret("End.", true);
    await settled();
    expect(editor.view.state.selection.$head.parent.textContent).toBe("End.");
    editor.type("!");
    expect(editor.save()).toBe(`Start.${text}\nEnd.!\n`);
  });

  it("keeps what is written meanwhile in the list that still goes on", async () => {
    const items = Array.from({ length: 900 }, (_, i) => `- Item ${i} of a list that goes on`).join("\n");
    const mine = `${items.replace("Item 1 ", "Item 1 (mine) ").replace("Item 2 of", "Item 2 **of**")}\n`;
    editor.open("");
    paste({ "text/plain": items });
    await halfWay();
    editor.caret("Item 1 ", true).type("(mine) ");
    const { state } = editor.view;
    const of = findText(state.doc, "Item 2 of") + "Item 2 ".length;
    editor.view.dispatch(state.tr.addMark(of, of + 2, state.schema.marks.strong!.create()));
    const halfway = editor.save();
    await settled();
    expect(editor.save()).toBe(mine);
    expect(halfway).toBe(mine);
  });

  it("gets a turn between parts, of which none is large, and is saved once, at the end", async () => {
    editor.open("Start.\n").caret("Start.", true);
    const sizes: number[] = [];
    const dispatch = editor.view.dispatch.bind(editor.view);
    vi.spyOn(editor.view, "dispatch").mockImplementation((tr) => {
      if (tr.getMeta("addToHistory") === false && tr.docChanged) sizes.push(tr.doc.content.size - tr.before.content.size);
      dispatch(tr);
    });
    const ends: boolean[] = [];
    const stop = onBigPaste(editor.view, { settled: () => ends.push(bigPasteBusy(editor.view)) });
    paste({ "text/plain": notes("Paragraph", BIG_PASTE_CHARS * 4) });
    await settled();
    await turn();
    stop();
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.max(...sizes)).toBeLessThan(BIG_PASTE_CHARS * 2.5);
    expect(ends).toEqual([false]);
  });
});

describe("taking it back", () => {
  it("is one undo, however long it took and whatever was typed elsewhere meanwhile", async () => {
    // Every change comes a second after the one before it, which the history takes for something else done.
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => (now += 1000));
    editor.open("Above.\n\nUnder.\n").caret("Above.", true);
    paste({ "text/plain": notes() });
    await halfWay();
    editor.caret("Under.", true).type("!");
    await settled();
    const pasted = editor.doc.childCount;
    editor.run(undo);
    expect(editor.save()).toContain("\nUnder.\n");
    expect(editor.doc.childCount).toBe(pasted);
    editor.run(undo);
    expect(editor.save()).toBe("Above.\n\nUnder.\n");
  });

  it("half-way ends it, and redo lets it go on", async () => {
    const text = notes();
    editor.open("");
    paste({ "text/plain": text });
    await halfWay();
    editor.run(undo);
    expect(bigPasteBusy(editor.view)).toBe(false);
    for (let i = 0; i < 5; i++) await turn();
    expect(editor.doc.textContent).toBe("");
    editor.run(redo);
    await settled();
    expect(editor.save()).toBe(text);
  });

  it("by deleting it all half-way ends it too", async () => {
    editor.open("Above.\n\nUnder.\n").caret("Above.", true);
    paste({ "text/plain": notes() });
    await halfWay();
    const { view } = editor;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, view.state.doc.content.size - 1)).deleteSelection());
    expect(bigPasteBusy(view)).toBe(false);
    for (let i = 0; i < 5; i++) await turn();
    expect(editor.doc.textContent).toBe("");
  });
});

describe("a page saved while it goes in", () => {
  it("has all of the text", async () => {
    const text = notes();
    editor.open("Above.\n\nUnder.\n").caret("Above.", true);
    paste({ "text/plain": `\n\n${text}` });
    await halfWay();
    const saved = editor.save();
    await settled();
    expect(saved).toBe(`Above.${text}\nUnder.\n`);
    expect(editor.save()).toBe(saved);
  });

  it("has all of a long list", async () => {
    const text = Array.from({ length: 900 }, (_, i) => `- Item ${i} of a list that goes on`).join("\n");
    editor.open("");
    paste({ "text/plain": text });
    await halfWay();
    expect(editor.save()).toBe(`${text}\n`);
    await settled();
    expect(editor.save()).toBe(`${text}\n`);
  });

  it("has all of it where it goes into a toggle", async () => {
    editor.open("<details><summary>Toggle</summary>\n\nInside.\n\n</details>\n").caret("Inside.", true);
    paste({ "text/plain": `One.\n\n${"Words of a paragraph that goes on.\n\n".repeat(900)}Last.` });
    await halfWay();
    // The toggle is written as one, with what is still to come in it.
    const saved = editor.save();
    expect(bigPasteBusy(editor.view)).toBe(true);
    await settled();
    expect(editor.save()).toBe(saved);
    expect(editor.doc.child(0).type.name).toBe("toggle");
    expect(editor.doc.child(0).textContent).toMatch(/^ToggleInside\.One\..*Last\.$/);
    expect(editor.save().match(/Words of/g)).toHaveLength(900);
    expect(editor.save()).toMatch(/\n\nLast\.\n\n<\/details>\n$/);
  });
});

describe("what comes after", () => {
  it("is quick to save: the pasted blocks are not written afresh each time", async () => {
    const serializer = editor.ctx.get(serializerCtx);
    let written = 0;
    editor.ctx.set(serializerCtx, (doc) => {
      written += doc.content.size;
      return serializer(doc);
    });
    editor.open("Above.\n\nUnder.\n");
    editor.ctx.set(serializerCtx, serializer);
    editor.caret("Above.", true);
    paste({ "text/plain": notes() });
    await settled();
    written = 0;
    editor.caret("Under.", true).type("!");
    expect(editor.save()).toContain("Under.!");
    expect(written).toBeLessThan(3000);
  });

  it("is quick to save under a long list, which is not read again", async () => {
    const parser = editor.ctx.get(parserCtx);
    let read = 0;
    editor.ctx.set(parserCtx, (text) => ((read += text.length), parser(text)));
    const items = Array.from({ length: 900 }, (_, i) => `- Item ${i} of a list that goes on`).join("\n");
    editor.open(`${items}\n\nUnder.\n`);
    editor.ctx.set(parserCtx, parser);
    editor.caret("Under.", true).type("!");
    read = 0;
    expect(editor.save()).toBe(`${items}\n\nUnder.!\n`);
    expect(read).toBeLessThan(200);
  });

  it("is quick to save under a long table that was not read from the file", async () => {
    const parser = editor.ctx.get(parserCtx);
    let read = 0;
    editor.ctx.set(parserCtx, (text) => ((read += text.length), parser(text)));
    editor.open("");
    editor.ctx.set(parserCtx, parser);
    const table = ["| a | b |", "| - | - |", ...Array.from({ length: 900 }, (_, r) => `| row ${r} | words |`)].join("\n");
    editor.view.dispatch(editor.view.state.tr.insert(0, parser(`Over.\n\n${table}\n\nUnder.`)!.content));
    editor.caret("Under.", true).type("!");
    const saved = editor.save();
    expect(saved.match(/^\| row \d+/gm)).toHaveLength(900);
    editor.type("!");
    read = 0;
    expect(editor.save()).toBe(saved.replace("Under.!", "Under.!!"));
    expect(read).toBeLessThan(200);
  });

  it("is quick to save when a long list was put under another, and is written so that they stay two, once", async () => {
    const parser = editor.ctx.get(parserCtx);
    let read = 0;
    editor.ctx.set(parserCtx, (text) => ((read += text.length), parser(text)));
    editor.open("- one\n- two\n\nx\n\nUnder.\n").caret("x");
    editor.ctx.set(parserCtx, parser);
    const { view } = editor;
    view.dispatch(view.state.tr.delete(view.state.selection.from, view.state.selection.from + 1));
    paste({ "text/html": `<ul>${Array.from({ length: 900 }, (_, i) => `<li>Item ${i} of the list</li>`).join("")}</ul>`, "text/plain": "x" });
    await settled();
    editor.caret("Under.", true).type("!");
    const saved = editor.save();
    expect(saved).toMatch(/^- one\n- two\n\n\* Item 0 of/);
    editor.type("!");
    read = 0;
    expect(editor.save()).toBe(saved.replace("Under.!", "Under.!!"));
    expect(read).toBeLessThan(200);
  });

  it("takes two large pastes at once, each where it was put", async () => {
    const [one, two] = [notes("First"), notes("Second")];
    editor.open("Above.\n\nUnder.\n").caret("Above.", true);
    paste({ "text/plain": `\n${one}` });
    await halfWay();
    editor.caret("Under.", true);
    paste({ "text/plain": `\n${two}` });
    await settled();
    expect(editor.save()).toBe(`Above.${one}\nUnder.${two}`);
    editor.run(undo);
    expect(editor.save()).toBe(`Above.${one}\nUnder.\n`);
    editor.run(undo);
    expect(editor.save()).toBe("Above.\n\nUnder.\n");
  });
});

/** `n` paragraphs and lists as a word processor puts them on the clipboard. */
function formatted(n: number): string {
  const part = (i: number) =>
    i % 5 === 2 ? `<ul><li><p>Item ${i} one</p></li><li><p>Item ${i} two</p></li></ul>` : `<p class="MsoNormal">Paragraph ${i}: ${"words that fill a line ".repeat(8)}<b>bold ${i}</b></p>`;
  return `<html><body><!--StartFragment--><div class="WordSection1">${Array.from({ length: n }, (_, i) => part(i)).join("\n")}</div><!--EndFragment--></body></html>`;
}

describe("formatted text", () => {
  it("goes in in parts, and gives what it gives in one go", async () => {
    const html = formatted(200);
    // `pasteText` and `pasteHTML` of the view are the editor's own way, in one go.
    editor.open("Above. Rest.\n\nUnder.\n").caret("Above.", true);
    editor.view.pasteHTML(html, new ClipboardEvent("paste"));
    const whole = shape(editor.doc);
    editor.open("Above. Rest.\n\nUnder.\n").caret("Above.", true);
    expect(paste({ "text/html": html, "text/plain": "x" }).defaultPrevented).toBe(true);
    expect(bigPasteBusy(editor.view)).toBe(true);
    expect(editor.doc.childCount).toBeLessThan(150);
    await settled();
    expect(shape(editor.doc)).toBe(whole);
    editor.run(undo);
    expect(editor.save()).toBe("Above. Rest.\n\nUnder.\n");
  });

  it("is all in a page that is saved half-way", async () => {
    editor.open("Above.\n\nUnder.\n").caret("Above.", true);
    paste({ "text/html": formatted(200), "text/plain": "x" });
    await halfWay();
    const saved = editor.save();
    expect(bigPasteBusy(editor.view)).toBe(true);
    await settled();
    expect(editor.save()).toBe(saved);
    expect(saved.match(/Paragraph \d+:/g)).toHaveLength(160);
    expect(saved.endsWith("\n\nUnder.\n")).toBe(true);
  });

  it("keeps two lists two, also when the second is long", async () => {
    editor.open("");
    paste({ "text/html": `<ul><li>Alone</li></ul><ul>${Array.from({ length: 900 }, (_, i) => `<li>Item ${i} of the list</li>`).join("")}</ul><p>After</p>`, "text/plain": "x" });
    expect(bigPasteBusy(editor.view)).toBe(true);
    await settled();
    expect(editor.types()).toEqual(["bullet_list", "bullet_list", "paragraph"]);
    editor.open(editor.save());
    expect(editor.types()).toEqual(["bullet_list", "bullet_list", "paragraph"]);
  });

  it("puts a long table in by its rows, and a long list by its items", async () => {
    const row = (r: number) => `<tr>${Array.from({ length: 5 }, (_, c) => `<td>r${r} c${c}</td>`).join("")}</tr>`;
    const list = `<ul>${Array.from({ length: 400 }, (_, i) => `<li>Item ${i} of the list</li>`).join("")}</ul>`;
    editor.open("");
    paste({ "text/html": `<p>Before</p><table><tbody>${Array.from({ length: 150 }, (_, r) => row(r)).join("")}</tbody></table>${list}<p>After</p>`, "text/plain": "x" });
    expect(editor.types()).toEqual(["paragraph", "table", "paragraph"]);
    const rows = editor.doc.child(1).childCount;
    expect(rows).toBeLessThan(100);
    // Saved now, it has all of the table and the list, though neither can be written by halves.
    const saved = editor.save();
    expect(editor.doc.child(1).childCount).toBe(rows);
    await settled();
    expect(editor.types()).toEqual(["paragraph", "table", "bullet_list", "paragraph"]);
    expect(editor.doc.child(1).childCount).toBe(150);
    expect(editor.doc.child(2).childCount).toBe(400);
    expect(saved.replace(/ +|-+/g, " ")).toBe(editor.save().replace(/ +|-+/g, " "));
    // In pieces, its columns are filled up to the widest cell of each piece.
    expect(saved.match(/^\| r\d+ c0/gm)).toHaveLength(150);
    editor.run(undo);
    expect(editor.doc.textContent).toBe("");
  });

  it("has what is written meanwhile in a table that is there in part, and all of its rows", async () => {
    const rows = (n: number, cell: (r: number) => string) => Array.from({ length: n }, (_, r) => `${cell(r)}\tb${r}\tsome words in a cell ${r}`).join("\n");
    editor.open("Above.\n\nUnder.\n").caret("Above.", true).press("Enter");
    paste({ "text/plain": rows(900, (r) => `a${r}`) });
    await halfWay();
    editor.caret("a1", true).type(" mine");
    // Written once, then when more of it has landed.
    for (let i = 0; i < 2; i++) {
      const saved = editor.save();
      expect(saved.match(/^\| a\d+/gm)).toHaveLength(900);
      expect(saved).toMatch(/^\| a1 mine +\| b1/m);
      if (i === 0) await halfWay();
    }
    const halfway = editor.save();
    await settled();
    expect(editor.save().replace(/ +|-+/g, " ")).toBe(halfway.replace(/ +|-+/g, " "));
    expect(halfway).toMatch(/^Above\.\n\n\| a0 .*\n\nUnder\.\n$/s);
  });

  it("is prepared for a save a little at a time, and is the same text then", async () => {
    const html = `<p>Start</p><ol start="4">${Array.from({ length: 700 }, (_, i) => `<li>Item ${i} of it</li>`).join("")}</ol>${formatted(150)}<blockquote>${"<p>Quoted words of somebody.</p>".repeat(300)}</blockquote><p>End</p>`;
    editor.open("Above.\n");
    editor.caret("Above.", true);
    paste({ "text/html": html, "text/plain": "x" });
    let times = 0;
    while (spellAhead(editor.view)) times++;
    expect(times).toBeGreaterThan(5);
    const saved = editor.save();
    await settled();
    expect(editor.save()).toBe(saved);
    expect(saved).toContain("\n703. Item 699 of it\n");
  });
});
