// What stands in a list item is still there, block by block, when the page is opened again, however
// close together an item's blocks are written; and a table with a long cell stays a small file.

import { Fragment, Slice, type Node, type NodeType } from "@milkdown/kit/prose/model";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { parserCtx, schemaCtx } from "@milkdown/kit/core";
import { sameContent } from "./content";
import { topLevel } from "./milkdown-codec";

const editor = useTestEditor();
const read = (markdown: string): Node[] => topLevel(editor.ctx.get(parserCtx)(markdown));
/** Every kind of block that can stand in an item, as Markdown. */
const BLOCKS = {
  paragraph: "Words.",
  heading: "### Heading",
  code: "```js\ncode()\n\nmore()\n```",
  quote: "> Quoted",
  callout: "> [!tip] Title\n> Body",
  divider: "---",
  table: "| x | y |\n| - | - |\n| 1 | 2 |",
  math: "$$\nx^2\n$$",
  toggle: "<details><summary>Title</summary>\n\nInside.\n\n</details>",
  bullets: "- under one\n- under two",
  numbers: "4. four\n5. five",
  picture: "![alt](https://example.com/a.png)",
  html: "<div>\nraw\n</div>",
};
const kinds = Object.keys(BLOCKS) as (keyof typeof BLOCKS)[];

/** Opens a page whose list holds `blocks` after the first line of its first item, as a paste there leaves them. */
function itemWith(list: string, blocks: Node[]): Node[] {
  editor.open(list);
  const { view } = editor;
  editor.caret("one", true);
  const { $from } = view.state.selection;
  view.dispatch(view.state.tr.replace($from.after(), $from.after(), new Slice(Fragment.from(blocks), 0, 0)));
  return topLevel(editor.doc);
}

describe("blocks in a list item", () => {
  it.each(kinds)("%s and any other after it are written so that they read back", (first) => {
    for (const second of kinds) {
      for (const list of ["- one\n- two\n", "3. one\n4. two\n", "- [ ] one\n- [ ] two\n"]) {
        const now = itemWith(list, [...read(BLOCKS[first]), ...read(BLOCKS[second]), ...read("Last.")]);
        const saved = editor.save();
        expect(sameContent(read(saved), now), `${first}, ${second}:\n${saved}`).toBe(true);
      }
    }
  });

  it("read back in a callout too, whatever comes first in it", () => {
    for (const kind of kinds) {
      const [callout] = read(`> [!tip] Title\n>\n> ${BLOCKS[kind].replace(/\n/g, "\n> ")}`);
      editor.open("");
      editor.view.dispatch(editor.view.state.tr.replaceWith(0, editor.doc.content.size, callout!));
      expect(sameContent(read(editor.save()), [callout!]), `${kind}:\n${editor.save()}`).toBe(true);
    }
  });

  it("stand close together where nothing can run together", () => {
    itemWith("- one\n- two\n", [...read("- under\n- it"), ...read("```\ncode\n```")]);
    expect(editor.save()).toBe("- one\n  - under\n  - it\n  ```\n  code\n  ```\n- two\n");
  });
});

describe("a table with a long cell", () => {
  const long = "Words that go on. ".repeat(1000).trim();
  /** Puts `long` into the cell that says r1c1. */
  const fill = () => {
    editor.caret("r1c1", true);
    editor.view.dispatch(editor.view.state.tr.insertText(` ${long}`));
  };
  const rows = Array.from({ length: 200 }, (_, r) => [`r${r}c0`, `r${r}c1`, `r${r}c2`]);
  const text = ["| a | b | c |", "| - | - | - |", ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");

  it("keeps the lines the file had", () => {
    editor.open(`${text}\n`);
    fill();
    expect(editor.save()).toBe(`${text.replace("r1c1", `r1c1 ${long}`)}\n`);
  });

  it("is not filled up with spaces when it is new", () => {
    editor.open("");
    const { nodes } = editor.ctx.get(schemaCtx);
    const { table, table_header_row, table_header, table_row, table_cell, paragraph } = nodes as Record<string, NodeType>;
    const row = (type: NodeType, cell: NodeType, words: string[]) => type.create(null, words.map((word) => cell.create(null, paragraph!.create(null, type.schema.text(word)))));
    const { view } = editor;
    view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, table!.create(null, [row(table_header_row!, table_header!, ["a", "b", "c"]), ...rows.map((r) => row(table_row!, table_cell!, r))])));
    // Short columns stand under each other as before.
    expect(editor.save().split("\n").slice(0, 3)).toEqual(["| a      | b      | c      |", "| ------ | ------ | ------ |", "| r0c0   | r0c1   | r0c2   |"]);
    fill();
    const saved = editor.save();
    expect(saved.length).toBeLessThan(text.length + long.length + 200 * 100);
    expect(sameContent(read(saved), topLevel(editor.doc))).toBe(true);
  });
});
