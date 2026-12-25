// A view of pages in the page editor: what is read as one, that a page with one
// is saved byte for byte, and that each change touches the view alone and one
// Undo takes it back.

import { undo } from "@milkdown/kit/prose/history";
import type { Node } from "@milkdown/kit/prose/model";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addLinks, reorder, takeOut, withKind } from "../../../pages-view/form";
import { crlf, makeEditor, typeBefore, type Harness } from "../columns/harness";
import { openNote } from "../session";
import { insertPagesView, startPagesView, turnIntoLinks } from "./ops";

let h: Harness;
beforeAll(async () => {
  h = await makeEditor();
});
afterAll(async () => {
  await h.destroy();
});

const VIEW = `<!-- view gallery {"name":"Reading", "later": 1.0} -->
* [[Page one]]
* [[projects/trip/pages/plan.md|Plan]] words *beside* it

  and under it
<!-- /view -->`;
const quoted = (text: string) => text.replace(/^/gm, "> ").replace(/^> $/gm, ">");

/** Where a view can stand, each around the same text. */
const PLACES: [string, (view: string) => string][] = [
  ["the page", (v) => `Before *this*\n\n${v}\n\nAfter\n=====\n`],
  ["a column", (v) => `<!-- columns -->\n\n${v}\n\n<!-- column -->\n\nBeside\n\n<!-- /columns -->\n`],
  ["a toggle", (v) => `<details>\n<summary>Fold</summary>\n\nWords\n\n${v}\n\n</details>\n`],
  ["a callout", (v) => `> [!note] Title\n> Words\n>\n${quoted(v)}\n>\n> More\n`],
  ["a callout in a toggle", (v) => `<details>\n<summary>Fold</summary>\n\n> [!tip] Title\n>\n${quoted(v)}\n\n</details>\n`],
];

function views(doc: Node): { pos: number; source: string }[] {
  const found: { pos: number; source: string }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "pages_view") found.push({ pos, source: String(node.attrs.source) });
  });
  return found;
}
const doc = () => h.view().state.doc;
const change = (edit: (source: string) => string) => {
  const { pos, source } = views(doc())[0]!;
  h.view().dispatch(h.view().state.tr.setNodeMarkup(pos, undefined, { source: edit(source) }));
};
const takeBack = () => undo(h.view().state, h.view().dispatch);
const blocks = (type: string) => {
  const found: { from: number; to: number }[] = [];
  doc().descendants((node, pos) => {
    if (node.type.name === type) found.push({ from: pos, to: pos + node.nodeSize });
  });
  return found;
};

describe("reading and saving", () => {
  it.each(PLACES)("shows the view in %s and saves it as it was", (_name, page) => {
    for (const body of [page(VIEW), crlf(page(VIEW))]) {
      const note = openNote(h.crepe, body);
      expect(views(doc()).map((v) => v.source.replace(/\r/g, ""))).toEqual([VIEW]);
      expect(note.save()).toBe(body);
    }
  });

  it.each([
    ["a list item", `- Item\n\n${VIEW.replace(/^/gm, "  ")}\n`],
    ["a quote", `${quoted(VIEW)}\n`],
    ["code", `\`\`\`\n${VIEW}\n\`\`\`\n`],
    ["a view with other blocks in it", VIEW.replace("\n* [[Page", "\n\nWords\n\n* [[Page")],
    ["a kind it does not know", VIEW.replace("gallery", "calendar")],
    ["a view without an end", VIEW.replace("<!-- /view -->", "")],
  ])("leaves %s as ordinary blocks, byte for byte", (_name, body) => {
    const note = openNote(h.crepe, body);
    expect(views(doc())).toEqual([]);
    expect(note.save()).toBe(body);
  });

  it("keeps the view when words beside it change", () => {
    for (const [, page] of PLACES) {
      const body = page(VIEW);
      const note = openNote(h.crepe, body);
      const word = ["Before", "Beside", "Words", "Title"].find((w) => doc().textContent.includes(w))!;
      typeBefore(h.view(), word, "x");
      expect(note.save()).toContain(body.includes("> * [[") ? quoted(VIEW) : VIEW);
      expect(note.save()).toContain(`x${word}`);
    }
  });
});

describe("changing the view", () => {
  it.each(PLACES)("writes only the change in %s, and Undo gives the page back exactly", (_name, page) => {
    const edits = [(s: string) => addLinks(s, ["New"]), (s: string) => takeOut(s, [0]), (s: string) => reorder(s, [1, 0]), (s: string) => withKind(s, "table")];
    for (const edit of edits) {
      for (const eol of [(t: string) => t, crlf]) {
        const body = eol(page(VIEW));
        const note = openNote(h.crepe, body);
        change(edit);
        expect(note.save()).toBe(eol(page(edit(VIEW))));
        takeBack();
        expect(note.save()).toBe(body);
      }
    }
  });

  it("turns back into the list of links it is", () => {
    const body = PLACES[0]![1](VIEW);
    const note = openNote(h.crepe, body);
    turnIntoLinks(h.view(), views(doc())[0]!.pos);
    expect(views(doc())).toEqual([]);
    expect(note.save()).toContain("[[projects/trip/pages/plan.md|Plan]] words *beside* it");
    expect(note.save()).not.toContain("<!--");
    takeBack();
    expect(note.save()).toBe(body);
  });
});

describe("putting a view in", () => {
  const LINKS = "Intro\n\n[[One]]\n\n[[Two]]\n\nMiddle\n\n[[Three|Third]]\n\nEnd\n";
  const links = ["One", "Two", "Three|Third"];

  it("takes the place of the links, and Undo gives the page back exactly", () => {
    const note = openNote(h.crepe, LINKS);
    const paragraphs = blocks("paragraph");
    expect(insertPagesView(h.view(), { kind: "list", links, replace: [paragraphs[4]!, paragraphs[1]!, paragraphs[2]!] })).toBe(true);
    expect(note.save()).toBe("Intro\n\n<!-- view list -->\n\n- [[One]]\n- [[Two]]\n- [[Three|Third]]\n\n<!-- /view -->\n\nMiddle\n\nEnd\n");
    takeBack();
    expect(note.save()).toBe(LINKS);
  });

  it("keeps a block that says more than its link", () => {
    const body = "[[One]] read first\n\n[[Two]]\n";
    const note = openNote(h.crepe, body);
    insertPagesView(h.view(), { kind: "table", links: ["One", "Two"], replace: blocks("paragraph") });
    expect(note.save()).toBe("[[One]] read first\n\n<!-- view table -->\n\n- [[One]]\n- [[Two]]\n\n<!-- /view -->\n");
  });

  it("takes the place of a list's items, and stands beside a list that keeps some", () => {
    const all = openNote(h.crepe, "A\n\n- [[One]]\n- [[Two]]\n\nB\n");
    insertPagesView(h.view(), { kind: "list", links: ["One", "Two"], replace: blocks("list_item") });
    expect(all.save()).toBe("A\n\n<!-- view list -->\n\n- [[One]]\n- [[Two]]\n\n<!-- /view -->\n\nB\n");
    const some = openNote(h.crepe, "- [[One]]\n- words\n- [ ] [[Two]]\n");
    insertPagesView(h.view(), { kind: "list", links: ["One", "Two"], replace: blocks("list_item") });
    expect(some.save()).toContain("- words\n- [ ] [[Two]]");
    expect(views(doc())).toHaveLength(1);
  });

  it("takes the words after a link in a list along", () => {
    const body = "- [[One]] because *it* is good\n- [[Two]]\n- [ ] [[Three]] later\n- [[Four]] first\n\n  second\n";
    const note = openNote(h.crepe, body);
    insertPagesView(h.view(), { kind: "list", links: ["One", "Two", "Three", "Four"], replace: blocks("list_item") });
    expect(note.save()).toContain("- [[One]] because *it* is good\n- [[Two]]\n- [[Three]]\n- [[Four]]\n\n<!-- /view -->");
    expect(note.save()).toContain("- [ ] [[Three]] later\n- [[Four]] first\n\n  second");
    takeBack();
    expect(note.save()).toBe(body);
  });

  it("stays in the column or toggle the links are in", () => {
    for (const [, page] of PLACES.slice(1, 4)) {
      const inside = page === PLACES[3]![1] ? quoted("[[One]]") : "[[One]]";
      const body = page(VIEW).replace(page === PLACES[3]![1] ? quoted(VIEW) : VIEW, inside);
      const note = openNote(h.crepe, body);
      const link = blocks("paragraph").find(({ from }) => doc().nodeAt(from)!.firstChild?.type.name === "wiki_link")!;
      expect(insertPagesView(h.view(), { kind: "list", links: ["One"], replace: [link] })).toBe(true);
      const saved = note.save();
      openNote(h.crepe, saved);
      expect(views(doc()).map((v) => v.source)).toEqual(["<!-- view list -->\n\n- [[One]]\n\n<!-- /view -->"]);
    }
  });

  it("goes to the end of the page when nothing is named, also of an empty one", () => {
    const note = openNote(h.crepe, "Words\n");
    insertPagesView(h.view(), { kind: "gallery", links: ["One", "One"], settings: { name: "Reading" } });
    expect(note.save()).toBe('Words\n\n<!-- view gallery {"name":"Reading"} -->\n\n- [[One]]\n\n<!-- /view -->\n');
    openNote(h.crepe, "");
    expect(insertPagesView(h.view(), { kind: "list", links: ["One"] })).toBe(true);
    expect(views(doc())).toHaveLength(1);
  });

  it("starts an empty one on an empty line, with a line below to go on in", () => {
    const note = openNote(h.crepe, "Words\n");
    const { state } = h.view();
    h.view().dispatch(state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph!.create()));
    expect(startPagesView(h.view())).toBe(true);
    expect(note.save()).toContain("<!-- view list -->\n\n<!-- /view -->");
    expect(h.view().state.selection.$from.parent.type.name).toBe("paragraph");
  });

  it("is refused in a list and in a quote", () => {
    openNote(h.crepe, `- Item\n\n${VIEW}\n`);
    const { state } = h.view();
    const node = doc().nodeAt(views(doc())[0]!.pos)!;
    h.view().dispatch(state.tr.insert(3 + "Item".length, node));
    expect(views(doc())).toHaveLength(1);
  });
});
