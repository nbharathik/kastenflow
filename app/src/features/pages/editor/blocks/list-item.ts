// A list item as Kasten makes and writes it: the blocks inside a new one stand
// close together, so a list nested in it is written without blank lines around
// it (an item read from a file keeps the spacing the file has), and one with
// nothing in it is written as just its marker, `-` or `- [ ]`.

import { paragraphSchema } from "@milkdown/kit/preset/commonmark";
import { extendListItemSchemaForTask } from "@milkdown/kit/preset/gfm";
import { $remark } from "@milkdown/kit/utils";

import type { RemarkProcessor } from "../remark-context";
import { eachParent, type MdNode } from "./mdast";

export const listItemSpacing = extendListItemSchemaForTask.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return { ...base, attrs: { ...base.attrs, spread: { default: false, validate: "boolean" } } };
});

/** An empty line is written as nothing. Milkdown writes `<br />`, which other apps show and count as words. */
export const emptyLine = paragraphSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    toMarkdown: {
      ...base.toMarkdown,
      runner: (state, node) => {
        if (node.content.size > 0) base.toMarkdown.runner(state, node);
        else state.openNode("paragraph").closeNode();
      },
    },
  };
});

/** GitHub's Markdown reads a box only with words after it; an empty to-do is one too. */
export const remarkEmptyTodo = $remark("kastenEmptyTodo", () => function (this: RemarkProcessor) {
  return (tree, file) => {
    const src = String(file);
    eachParent(tree as MdNode, (parent) => {
      const line = parent.children[0];
      const words = line?.children?.[0];
      if (parent.type !== "listItem" || line?.type !== "paragraph" || line.children!.length !== 1 || words?.type !== "text") return;
      const box = /^\[([ xX])\]$/.exec(words.value ?? "");
      // `\\[ ]` is text that says so.
      if (!box || src[words.position?.start.offset ?? -1] !== "[") return;
      (parent as MdNode & { checked?: boolean }).checked = box[1] !== " ";
      line.children = [];
    });
  };
});

interface WriteState {
  bulletCurrent?: string;
  options: { incrementListMarker?: boolean };
  createTracker(info: object): { move(text: string): string; shift(columns: number): void; current(): object };
  enter(construct: string): () => void;
  containerFlow(node: MdNode, info: object): string;
  indentLines(text: string, map: (line: string, index: number, blank: boolean) => string): string;
}
type Item = MdNode & { checked?: boolean | null };
type List = MdNode & { ordered?: boolean; start?: number | null };

/** Writes an item. As remark does, but with its box though it holds no words. */
export function writeItem(node: Item, parent: List | undefined, state: WriteState, info: object): string {
  let marker = state.bulletCurrent ?? "-";
  if (parent?.type === "list" && parent.ordered) marker = String((parent.start ?? 1) + parent.children!.indexOf(node)) + marker;
  const size = marker.length + 1;
  const box = typeof node.checked === "boolean" && node.children?.[0]?.type === "paragraph" ? (node.checked ? " [x]" : " [ ]") : "";
  const tracker = state.createTracker(info);
  tracker.move(`${marker}${box} `);
  tracker.shift(size);
  const exit = state.enter("listItem");
  const text = state.indentLines(state.containerFlow(node, tracker.current()), (line, index, blank) =>
    index > 0 ? (blank ? "" : " ".repeat(size)) + line : marker + box + (blank ? "" : " ") + line,
  );
  exit();
  return text;
}

/** An empty item right under a line of text would be read as part of it: an empty line keeps them apart. */
export function keepEmptyItemApart(left: MdNode, right: MdNode): number | undefined {
  const [first] = right.type === "list" ? (right.children ?? []) : [];
  if (left.type !== "paragraph" || !first || typeof (first as Item).checked === "boolean") return undefined;
  const line = first.children?.[0];
  return !line || (line.type === "paragraph" && !line.children?.length) ? 1 : undefined;
}

/** Blocks that end by themselves or with their line, and blocks that begin one whatever stands above them. */
const ENDS = new Set(["paragraph", "heading", "code", "thematicBreak", "math"]);
const BEGINS = new Set(["heading", "code", "blockquote", "math"]);

/** The blocks of an item stand close together, but not where one would take in the next: a line under a quote or a nested list goes on
 * with it, a table or a divider under a line of text is part of that line, and a table takes any line for a row. */
export function keepApartInItem(left: MdNode, right: MdNode, parent: MdNode): number | undefined {
  // A callout's first line and what is in it are one (blocks/callout.ts).
  if (parent.type !== "listItem" || left.type === "calloutHeader") return undefined;
  const line = left.type === "paragraph";
  // HTML goes on until an empty line.
  const ends = ENDS.has(left.type) && !(line && left.children?.[0]?.type === "html");
  if (right.type === "list") return left.type === "list" || (ends && (!line || interrupts(right))) ? undefined : 1;
  if (right.type === "paragraph" || right.type === "thematicBreak") return ends && !line ? undefined : 1;
  return BEGINS.has(right.type) && (ends || left.type === "list") ? undefined : 1;
}

/** Whether a list begins right under a line of text: one with numbers does only from 1 on. */
const interrupts = (list: List) => !list.ordered || (list.start ?? 1) === 1;

/** A callout's body stands right under its first line, but for what would be read as part of that line, or as less than it is. */
export function keepUnderHeader(left: MdNode, right: MdNode): number | undefined {
  if (left.type !== "calloutHeader") return undefined;
  const picture = right.type === "paragraph" && right.children?.length === 1 && right.children[0]!.type === "image";
  return picture || right.type === "thematicBreak" || (right.type === "list" && !interrupts(right)) ? 1 : 0;
}
