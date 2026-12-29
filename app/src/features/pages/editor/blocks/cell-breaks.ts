// A new line inside a table's cell. Markdown keeps a row on one line, so the file
// says `<br>`, as GitHub and Obsidian do; the page shows the line.

import { hardbreakFilterNodes } from "@milkdown/kit/preset/commonmark";
import type { Ctx } from "@milkdown/kit/ctx";
import { $remark } from "@milkdown/kit/utils";

import type { RemarkProcessor } from "../remark-context";
import { eachParent, type MdNode } from "./mdast";

const BREAK = /^<br\s*\/?>$/i;

/** Read as the text is parsed: Milkdown's own step takes every `<br>` out before the page's steps run. */
export const remarkCellBreaks = $remark("kastenCellBreaks", () => function (this: RemarkProcessor) {
  const owner = this as unknown as { parser?: (text: string, file: unknown) => unknown };
  const parser = owner.parser;
  if (parser)
    owner.parser = (text, file) => {
      const tree = parser(text, file) as MdNode;
      if (/<br/i.test(text))
        eachParent(tree, (parent) => {
          if (parent.type !== "tableCell") return;
          // One alone in a cell is how some editors, and Kasten once, wrote an empty one.
          if (parent.children.length === 1) return;
          parent.children = parent.children.map((child) => (child.type === "html" && BREAK.test((child.value ?? "").trim()) ? { type: "break", position: child.position } : child));
        });
      return tree;
    };
});

interface BreakState {
  stack: string[];
  unsafe: { character: string; inConstruct?: string | string[]; notInConstruct?: string | string[] }[];
}

/** Writes a line break: `<br>` in a cell, a space in a heading written on one line, else a backslash at the line's end. */
export function writeBreak(_node: unknown, _parent: unknown, state: BreakState, info: { before: string }): string {
  if (state.stack.includes("tableCell")) return "<br>";
  const list = (of: string | string[] | undefined) => (of === undefined ? [] : [of].flat());
  const oneLine = state.unsafe.some(
    (p) => p.character === "\n" && (list(p.inConstruct).length === 0 || list(p.inConstruct).some((c) => state.stack.includes(c))) && !list(p.notInConstruct).some((c) => state.stack.includes(c)),
  );
  return oneLine ? (/[ \t]/.test(info.before) ? "" : " ") : "\\\n";
}

/** Lets a cell hold line breaks; code still holds none. */
export function configureCellBreaks(ctx: Ctx): void {
  ctx.set(hardbreakFilterNodes.key, ["code_block"]);
}
