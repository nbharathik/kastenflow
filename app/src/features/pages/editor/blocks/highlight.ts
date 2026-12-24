// `==words==`, the highlighter of Obsidian and others: read, shown and written
// as the file has it. (A colour picked in the menu is a span, see color.ts.)

import { $markSchema, $remark } from "@milkdown/kit/utils";

import type { RemarkProcessor } from "../remark-context";
import { eachParent, type MdNode } from "./mdast";

/** Stands for anything between two texts: a link, bold words, a formula. */
const OTHER = "\u0000";

/** Where in `line` words are highlighted: from the first mark to after the last. Both marks hug the words. */
export function highlightsIn(line: string): { from: number; to: number }[] {
  if (!line.includes("==")) return [];
  return [...line.matchAll(/(?<!=)==(?![\s=])(?:(?!==)[^])*?[^\s=]==(?!=)/g)].map((found) => ({ from: found.index, to: found.index + found[0].length }));
}

/** The texts of a line in one string, everything else in it as one character each. */
export const lineOf = (children: readonly { type: string; value?: string }[]): string => children.map((child) => (child.type === "text" ? (child.value ?? "") : OTHER)).join("");

/** The places in a text node where the file has `\=`, which is an equals sign and no mark. */
function escapedIn(node: MdNode, src: string): Set<number> {
  const out = new Set<number>();
  const [start, end] = [node.position?.start.offset, node.position?.end.offset];
  if (start === undefined || end === undefined) return out;
  const raw = src.slice(start, end);
  if (!raw.includes("\\=")) return out;
  // The nth `=` of the text is the nth of the source, escaped or not.
  const signs = [...raw.matchAll(/(\\?)=/g)].map((m) => m[1] !== "");
  let nth = 0;
  [...(node.value ?? "")].forEach((char, i) => {
    if (char === "=" && signs[nth++]) out.add(i);
  });
  return out;
}

/** The part of `children` from `from` to `to`, counted as `lineOf` counts them. */
function part(children: readonly MdNode[], from: number, to: number): MdNode[] {
  const out: MdNode[] = [];
  let at = 0;
  for (const child of children) {
    const size = child.type === "text" ? (child.value ?? "").length : 1;
    const [a, b] = [Math.max(from - at, 0), Math.min(to - at, size)];
    if (a < b) out.push(child.type !== "text" ? child : a === 0 && b === size ? child : { type: "text", value: child.value!.slice(a, b) });
    at += size;
  }
  return out;
}

/** Puts the highlighted words of a line in nodes of their own. */
export function withHighlights(children: MdNode[], src: string): MdNode[] {
  let line = lineOf(children);
  if (!line.includes("==")) return children;
  let at = 0;
  for (const child of children) {
    if (child.type === "text") for (const i of escapedIn(child, src)) line = `${line.slice(0, at + i)}\\${line.slice(at + i + 1)}`;
    at += child.type === "text" ? (child.value ?? "").length : 1;
  }
  const found = highlightsIn(line);
  if (found.length === 0) return children;
  const out: MdNode[] = [];
  let done = 0;
  for (const { from, to } of found) {
    out.push(...part(children, done, from), { type: "kastenHighlight", children: part(children, from + 2, to - 2) });
    done = to;
  }
  return [...out, ...part(children, done, line.length)];
}

interface PhrasingState {
  createTracker(info: unknown): { move(value: string): string; current(): Record<string, unknown> };
  containerPhrasing(node: MdNode, info: Record<string, unknown>): string;
}

function kastenHighlight(node: MdNode, _parent: unknown, state: PhrasingState, info: unknown): string {
  const tracker = state.createTracker(info);
  let out = tracker.move("==");
  out += tracker.move(state.containerPhrasing(node, { before: "=", after: "=", ...tracker.current() }));
  return out + tracker.move("==");
}
kastenHighlight.peek = () => "=";

export const remarkHighlight = $remark("kastenHighlight", () => function (this: RemarkProcessor) {
  const data = this.data();
  (data.toMarkdownExtensions ??= []).push({ handlers: { kastenHighlight } });
  return (tree, file) => {
    const src = String(file);
    if (!src.includes("==")) return;
    eachParent(tree as MdNode, (parent) => {
      if (parent.children.some((c) => c.type === "text")) parent.children = withHighlights(parent.children, src);
    });
  };
});

export const highlightSchema = $markSchema("highlight", () => ({
  parseDOM: [{ tag: "mark" }],
  toDOM: () => ["mark", 0],
  parseMarkdown: {
    match: (node) => node.type === "kastenHighlight",
    runner: (state, node, markType) => {
      state.openMark(markType);
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === "highlight",
    runner: (state, mark) => void state.withMark(mark, "kastenHighlight"),
  },
}));
