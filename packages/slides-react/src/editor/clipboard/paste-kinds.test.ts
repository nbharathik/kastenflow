// What was copied elsewhere becomes the right thing at once: a table, a code block, a list, slides; each one step of undo.

import type { Element } from "@kasten-slides/wasm";
import { describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { goesOut } from "../canvas/paste-out.ts";
import { image } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { pasteOver } from "./commands.ts";
import { type ClipContents, EMPTY } from "./format.ts";
import { codeOf, readsAsCode } from "./paste-code.ts";
import { hasHeadings } from "./paste-slides.ts";
import { tableOf } from "./paste-table.ts";
import { rowsOfTexts } from "./table.ts";
import { pasteContents } from "./paste.ts";

const words = (text: string, html = ""): ClipContents => ({ ...EMPTY, text, html });
const TSV = "Region\tQ1\tQ2\r\nNorth\t12\t14\r\nSouth\t9\t11\r\n";
const EXCEL = "<html><head><style>td{color:red}</style></head><body><!--StartFragment--><table><tr><td>Region</td><td>Q1</td></tr><tr><td>North</td><td>12</td></tr></table></body></html>";
const PYTHON = "def f(x):\n    return x * 2\n\nprint(f(3))";

async function open(layout: string) {
  const host = new MemoryHost();
  const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 60_000 });
  session.slides.add({ layout });
  const paste = (contents: ClipContents, options = {}) => pasteContents({ session, ui: new EditorUi() }, contents, options);
  const added = () => session.slide.elements.find((e) => e.id === session.state.selection[0]) as Element;
  return { session, host, paste, added };
}

describe("cells copied elsewhere", () => {
  it("are a table in the slot, with a heading row, in one step of undo", async () => {
    const { session, paste, added } = await open("title-body");
    const before = JSON.stringify(session.slide);
    await paste(words(TSV));
    const table = added();
    expect(table).toMatchObject({ type: "table", placeholder: "body", headerRow: true });
    expect(table.type === "table" && rowsOfTexts(table.rows.map((row) => row.cells.map((cell) => cell.text)))).toEqual([["Region", "Q1", "Q2"], ["North", "12", "14"], ["South", "9", "11"]]);
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("are a table though the spreadsheet put a picture of them there too", async () => {
    const { paste, added } = await open("blank");
    await paste({ ...words("Region\tQ1\r\nNorth\t12", EXCEL), files: [new File(["x"], "image.png", { type: "image/png" })] });
    expect(added().type).toBe("table");
  });

  it("are read from Markdown, and words with a table among them stay words", () => {
    expect(rowsOfTexts(tableOf(words("| A | B |\n|---|:-:|\n| **x** | 2 |"))!)).toEqual([["A", "B"], ["x", "2"]]);
    expect(tableOf(words("See", `<p>See this:</p>${EXCEL}`))).toBeNull();
    expect(tableOf(words("Goals\n\tFaster\n\tCheaper"))).toBeNull();
    expect(tableOf(words("\tone\n\ttwo"))).toBeNull();
    expect(tableOf(words("Hello, Ann\nThanks, Bob"))).toBeNull();
  });

  it("go in the empty slot under the pointer, and at the pointer where there is none", async () => {
    const { session, paste, added } = await open("title-body");
    for (const at of [{ x: 600, y: 300 }, { x: 300, y: 80 }]) {
      session.select([]);
      await paste(words(TSV), { at });
      expect(added()).toMatchObject({ type: "table", placeholder: "body" });
      session.undo();
    }
    session.slides.add({ layout: "blank" });
    await paste(words(TSV), { at: { x: 600, y: 300 } });
    const box = session.elements.boxOf(added())!;
    expect([box.x + box.w / 2, box.y + box.h / 2].map(Math.round)).toEqual([600, 300]);
  });

  it("are words with Paste in place", async () => {
    const { paste, added } = await open("blank");
    await paste(words(TSV), { inPlace: true });
    expect(added().type).toBe("text");
  });
});

describe("code copied elsewhere", () => {
  it("is a code block in the slot, in its language, in one step of undo", async () => {
    const { session, paste, added } = await open("title-body");
    const before = JSON.stringify(session.slide);
    await paste(words(PYTHON));
    expect(added()).toMatchObject({ type: "code", placeholder: "body", language: "python", code: PYTHON });
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });

  it("is known by its fence, by the editor it is from and by the box of a page", () => {
    expect(codeOf(words("```ts\nlet a\n```"))).toEqual({ code: "let a", language: "typescript" });
    expect(codeOf({ ...words("plain = words"), mode: "rust" })).toEqual({ code: "plain = words", language: "rust" });
    expect(codeOf({ ...words(PYTHON), mode: "markdown" })).toBeNull();
    expect(codeOf(words("ls -l", '<pre><code class="language-bash">ls -l</code></pre>'))).toEqual({ code: "ls -l", language: "bash" });
  });

  it.each(["const a = 1;\nconsole.log(a);", "npm install\nnpm run build", "SELECT name\nFROM users;\nUPDATE users SET a = 1;", "<div>\n  <p>Hi</p>\n</div>"])("is known by sight: %s", (code) => expect(readsAsCode(code)).toBe(true));

  it.each([
    "Goals:\nFaster (by half)\nCheaper",
    "- let us begin\n- use the new plan\n- return home",
    "Import taxes rise.\nFrom Monday, prices follow.",
    "Dear Ann,\nthank you for the plan.\nBob",
    "For the team:\nWhile we wait:\nIf it rains:\nWe stay in",
    "a = b",
    "Use the back door\nReturn the key\nExport figures are up",
  ])("is not seen in words: %s", (text) => expect(readsAsCode(text)).toBe(false));
});

describe("an outline copied elsewhere", () => {
  it("is a list in a box of its own where no slot waits", async () => {
    const { paste, added } = await open("blank");
    await paste(words("Goals\n\tFaster\n\tCheaper\nRisks"));
    expect(added()).toMatchObject({ type: "text", text: { paragraphs: [{ list: "bullet" }, { list: "bullet", level: 1 }, { level: 1 }, { list: "bullet" }] } });
  });

  it("with headings is a slide for each, in the place of an empty slide, and one undo takes them back", async () => {
    const { session, host, paste } = await open("title-body");
    const notify = vi.fn();
    host.notify = notify;
    const before = JSON.stringify(session.deck.slides);
    await paste(words("# Goals\n- faster\n- cheaper\n\n# Risks\nTime"));
    expect(session.deck.slides).toHaveLength(3);
    expect(JSON.stringify(session.slide)).toContain("Goals");
    expect(notify).toHaveBeenCalledOnce();
    session.undo();
    expect(JSON.stringify(session.deck.slides)).toBe(before);
  });

  it("is no outline of slides with one heading, or where the marks are comments of code", async () => {
    expect(hasHeadings("# Goals\n- faster")).toBe(false);
    const { session, paste, added } = await open("blank");
    await paste(words("# first\ncd app\nnpm install\n# then\nnpm run build"));
    expect(session.deck.slides).toHaveLength(2);
    expect(added().type).toBe("code");
  });
});

describe("a paste in an open text box", () => {
  const picture = { ...EMPTY, files: [new File(["x"], "image.png", { type: "image/png" })] };
  it("goes on the slide when it is no words", () => {
    expect(goesOut(picture, false)).toBe(true);
    expect(goesOut(words(TSV), false)).toBe(true);
    expect(goesOut({ ...picture, text: "a note" }, false)).toBe(false);
  });
  it("of a video or code does so only from an empty box", () => {
    for (const text of ["https://youtu.be/dQw4w9WgXcQ", PYTHON]) expect([goesOut(words(text), true), goesOut(words(text), false)]).toEqual([true, false]);
    expect(goesOut(words("https://example.com"), true)).toBe(false);
  });
});

describe("Paste and replace", () => {
  it("puts the copied picture at the place and size of the one picked, cut and not squashed, in one step of undo", async () => {
    const { session } = await open("blank");
    const [wide, square] = session.elements.insert([image("assets/wide.png", { x: 0, y: 0, w: 200, h: 100 }), image("assets/square.png", { x: 300, y: 0, w: 80, h: 80 })]);
    session.clipboard.copy([square!]);
    const before = JSON.stringify(session.slide);
    session.select([wide!]);
    await pasteOver({ session });
    expect(session.elements.find([wide!])[0]).toMatchObject({ src: "assets/square.png", x: 0, y: 0, w: 200, h: 100, crop: { top: 0.25, bottom: 0.25 } });
    session.undo();
    expect(JSON.stringify(session.slide)).toBe(before);
  });
});
