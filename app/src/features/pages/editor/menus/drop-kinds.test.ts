// Every kind of block dropped into everything that holds blocks: the file says
// afterwards what the page shows, and one undo is the file of before.

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import { moveBlockTo } from "./move-block";
import { blockUnit } from "./units";

const editor = useTestEditor();

const KINDS: Record<string, string> = {
  text: "moved",
  heading: "## moved",
  "a list item": "- moved\n  - under it",
  "a to-do": "- [x] moved",
  "a toggle": "<details open>\n<summary>moved</summary>\n\nbody\n\n</details>",
  "a callout": "> [!tip] moved\n> body",
  "a quote": "> moved",
  code: "```js\nmoved\n```",
  "a table": "| moved | b |\n| --- | --- |\n| c | d |",
  "a formula": "$$\ny\n$$",
  "a line": "---",
  "a picture": "![a](b.png)",
  "an embed": "![[Page]]",
  columns: "<!-- columns -->\n\nmoved\n\n<!-- column -->\n\nright\n\n<!-- /columns -->",
};
/** What it lands in, always after the block with "here", or before the one with "HERE". */
const HOLDERS: Record<string, string> = {
  "a list": "- here\n- after",
  "a nested list": "- first\n  - here\n- after",
  "an item, above its nested list": "- first\n  - HERE\n- after",
  "a toggle": "<details open>\n<summary>title</summary>\n\nhere\n\nafter\n\n</details>",
  "an empty toggle": "<details open>\n<summary>here</summary>\n\n</details>",
  "a callout": "> [!tip] title\n> here\n>\n> after",
  "a quote": "> here\n>\n> after",
  "a column": "<!-- columns -->\n\nhere\n\n<!-- column -->\n\nafter\n\n<!-- /columns -->",
};

/** The page as its blocks and their words, without the empty line at its end. */
function shape(node: Node): string {
  if (node.isText) return node.text ?? "";
  const inner: string[] = [];
  node.forEach((child) => void inner.push(shape(child)));
  if (node.type.name === "doc" && inner.at(-1) === "paragraph()") inner.pop();
  return `${node.type.name}(${inner.join(", ")})`;
}

/** The place right after the line with "here", or before "HERE". */
function place(): number {
  const before = findText(editor.doc, "HERE");
  const $here = editor.doc.resolve(before < 0 ? findText(editor.doc, "here") : before);
  const depth = $here.depth > 1 && $here.node(-1).type.name === "list_item" ? -1 : undefined;
  return before < 0 ? $here.after(depth) : $here.before(depth);
}

describe.each(Object.entries(HOLDERS))("dropped into %s", (_into, holder) => {
  it.each(Object.entries(KINDS))("%s", (kind, block) => {
    const page = `${block}\n\nbetween\n\n${holder}\n`;
    editor.open(page);
    const before = shape(editor.doc);
    const first = editor.doc.firstChild!;
    const from = first.type.name === "bullet_list" ? { pos: 1, node: first.firstChild! } : blockUnit(editor.doc, 0)!;
    const tr = moveBlockTo(editor.view.state, from, place());
    // Columns stand on the page itself only.
    if (kind === "columns") return expect(tr).toBeNull();
    if (!tr) throw new Error("it did not land");
    editor.view.dispatch(tr);
    expect(editor.view.state.selection).toBeInstanceOf(NodeSelection);
    const shown = shape(editor.doc);
    expect(shown).not.toBe(before);
    const saved = editor.save();
    editor.press("z", { ctrlKey: true });
    expect(editor.save()).toBe(page);
    editor.open(saved);
    expect(shape(editor.doc)).toBe(shown);
  });
});
