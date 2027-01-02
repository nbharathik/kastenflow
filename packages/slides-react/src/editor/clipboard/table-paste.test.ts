// A table that is pasted onto a slide: it is a table there, in the slot that waited for one, and no prompt is left showing under it.

import { beforeEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { plainText } from "../factory.ts";
import { insertComposite } from "../insert-composite.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { insertTable } from "../table/new-table.ts";
import { EditorUi } from "../ui-state.ts";
import { pasteContents } from "./paste.ts";
import { forget } from "./store.ts";

beforeEach(forget);

const SHEET = "<style>td{color:red}</style><table><tr><td>City</td><td>People</td></tr><tr><td>Bonn</td><td>330000</td></tr></table>";
const contents = (html: string, text = "City\tPeople\nBonn\t330000") => ({ html, text, files: [], clip: null });
const EMPTY = [["text", "title"], ["text", "body"]];

async function open(layout = "title-body") {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  session.slides.add({ layout });
  session.select([]);
  return { session, ui: new EditorUi() };
}
const empty = (rows: number, columns: number) => Array.from({ length: rows }, () => Array.from({ length: columns }, () => plainText("")));
const kinds = (session: EditorSession) => session.slide.elements.map((element) => [element.type, element.placeholder ?? null]);

describe("a table on the clipboard", () => {
  it("takes the empty slot, with its words, in one step of undo", async () => {
    const { session, ui } = await open();
    await pasteContents({ session, ui }, contents(SHEET));
    expect(kinds(session)).toEqual([["text", "title"], ["table", "body"]]);
    const made = session.slide.elements[1]!;
    expect(made.type === "table" && made.rows.map((row) => row.cells.map((cell) => cell.text.paragraphs[0]?.runs[0]?.t))).toEqual([["City", "People"], ["Bonn", "330000"]]);
    session.undo();
    expect(kinds(session)).toEqual(EMPTY);
  });

  it("stays words when there are words beside it, or when it is pasted in place", async () => {
    const { session, ui } = await open();
    await pasteContents({ session, ui }, contents(`<p>Read this first</p>${SHEET}`, "Read this first\nCity\tPeople"));
    expect(kinds(session)).toEqual(EMPTY);
    expect(JSON.stringify(session.slide)).toContain("Read this first");
    session.undo();
    await pasteContents({ session, ui }, contents(SHEET), { inPlace: true });
    expect(kinds(session)).toEqual(EMPTY);
  });
});

describe("a table or a chart copied from another slide", () => {
  it.each(["table", "chart"])("takes the place of the empty slot it lands on: %s", async (what) => {
    const { session, ui } = await open();
    if (what === "table") insertTable(session, empty(3, 3));
    else insertComposite(session, "chart");
    const box = session.elements.boxOf(session.slide.elements[1]!);
    const clip = session.clipboard.copy()!;
    session.slides.add({ layout: "title-body" });
    session.select([]);
    await pasteContents({ session, ui }, { html: "", text: "", files: [], clip });
    expect(kinds(session)).toEqual([["text", "title"], [what, null]]);
    expect(session.elements.boxOf(session.slide.elements[1]!), "where it was on the other slide").toEqual(box);
    session.undo();
    expect(kinds(session)).toEqual(EMPTY);
  });

  it("leaves alone a slot it does not lie on, and one with words", async () => {
    const { session, ui } = await open("two-columns");
    insertTable(session, empty(2, 2));
    const clip = session.clipboard.copy()!;
    session.slides.add({ layout: "two-columns" });
    session.select([]);
    await pasteContents({ session, ui }, { html: "", text: "", files: [], clip });
    const roles = () => session.slide.elements.map((element) => element.placeholder);
    expect(roles()).toContain("body2");
    expect(roles()).not.toContain("body");
    session.slides.add({ layout: "title-body" });
    session.elements.setText(session.slide.elements[1]!.id, { paragraphs: [{ runs: [{ t: "Mine" }] }] });
    await pasteContents({ session, ui }, { html: "", text: "", files: [], clip });
    expect(roles()).toContain("body");
  });
});

it("a chart let go on an empty slot fills it", async () => {
  const { session } = await open();
  const slot = session.elements.boxOf(session.slide.elements[1]!)!;
  insertComposite(session, "chart", undefined, { x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 });
  expect(kinds(session)).toEqual([["text", "title"], ["chart", "body"]]);
  expect(session.elements.boxOf(session.slide.elements[1]!)).toEqual(slot);
});
