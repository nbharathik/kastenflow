// Toggles, stored as HTML details with Markdown inside:
//
//   <details>
//   <summary>Title</summary>
//
//   Body blocks.
//
//   </details>
//
// In the Markdown tree a toggle is several siblings: the opening HTML block,
// the body blocks and the closing HTML block. `findToggles` pairs them up, for
// the remark transform here and for the lossless layer's block ranges.

import { $command, $nodeSchema, $remark, $view } from "@milkdown/kit/utils";

import type { RemarkProcessor } from "../remark-context";
import { eachParent, htmlBlockValue, type MdNode } from "./mdast";
import { inlineMarkdown, isBlankBody, titleIn, titleMarkdown } from "./titles";

const OPENER = /^<details(\s+open)?\s*>\s*(?:<summary>([\s\S]*?)<\/summary>)?$/i;
const SUMMARY = /^<summary>([\s\S]*?)<\/summary>$/i;
const CLOSER = /^<\/details>$/i;

/** Parents whose children are blocks; a toggle can only live there. */
const BLOCK_PARENTS = new Set(["root", "blockquote", "listItem", "callout", "toggle", "footnoteDefinition"]);

export interface ToggleSpan {
  /** Index of the opening HTML block. */
  start: number;
  /** Index of the closing HTML block. */
  end: number;
  /** Index of the first body block. */
  bodyStart: number;
  open: boolean;
  summary: string;
}

/** Toggles among sibling blocks, outermost only; unmatched openers are left alone. */
export function findToggles<T>(children: readonly T[], htmlOf: (child: T) => string | null): ToggleSpan[] {
  const value = (i: number) => {
    const child = children[i];
    const html = child === undefined ? null : htmlOf(child);
    return html === null ? null : html.trim();
  };
  const spans: ToggleSpan[] = [];
  for (let i = 0; i < children.length; i++) {
    const opener = OPENER.exec(value(i) ?? "");
    if (!opener) continue;
    let summary = opener[2];
    let bodyStart = i + 1;
    const separate = summary === undefined ? SUMMARY.exec(value(i + 1) ?? "") : null;
    if (separate) {
      summary = separate[1];
      bodyStart = i + 2;
    }
    let depth = 0;
    let end = -1;
    for (let j = bodyStart; j < children.length && end < 0; j++) {
      const html = value(j);
      if (html === null) continue;
      if (OPENER.test(html)) depth++;
      else if (CLOSER.test(html)) {
        if (depth === 0) end = j;
        else depth--;
      }
    }
    if (end < 0) continue;
    spans.push({ start: i, end, bodyStart, open: opener[1] !== undefined, summary: summary ?? "" });
    i = end;
  }
  return spans;
}

/** A title as it may go into the page's HTML: no `<` the person typed can begin a tag there, so none ends the title
 * or the toggle (`</summary>`, `</details>`) or runs a script. The tags of formatting (`<u>`) stay. */
export function safeSummary(text: string): string {
  const summary = text.replace(/[\r\n]+/g, " ").replace(/\\</g, "&lt;");
  return /<\/?(summary|details|script|style|iframe|object|embed)\b/i.test(summary) ? summary.replace(/</g, "&lt;").replace(/>/g, "&gt;") : summary;
}

export function toggleOpener(open: boolean, summary: string): string {
  return `<details${open ? " open" : ""}>\n<summary>${safeSummary(summary)}</summary>`;
}

const toggleHeader = (node: MdNode, _parent: unknown, state: Parameters<typeof titleMarkdown>[1], info: unknown) => toggleOpener(node.open === true, titleMarkdown(node, state, info, ">", "<"));

export const remarkToggle = $remark("kastenToggle", () => function (this: RemarkProcessor) {
  (this.data().toMarkdownExtensions ??= []).push({ handlers: { toggleHeader } });
  return (tree: unknown) => {
    eachParent(tree as MdNode, (parent) => {
      if (!BLOCK_PARENTS.has(parent.type)) return;
      const spans = findToggles(parent.children, htmlBlockValue);
      if (spans.length === 0) return;
      const children: MdNode[] = [];
      let k = 0;
      for (const s of spans) {
        children.push(...parent.children.slice(k, s.start));
        const title: MdNode = { type: "toggleTitle", children: inlineMarkdown(this, s.summary) };
        children.push({ type: "toggle", open: s.open, children: [title, ...parent.children.slice(s.bodyStart, s.end)] });
        k = s.end + 1;
      }
      children.push(...parent.children.slice(k));
      parent.children = children;
    });
  };
});

export const toggleTitleSchema = $nodeSchema("toggle_title", () => ({
  content: "inline*",
  defining: true,
  selectable: false,
  parseDOM: [{ tag: "summary" }],
  toDOM: () => ["summary", 0],
  parseMarkdown: {
    match: (node) => node.type === "toggleTitle",
    runner: (state, node, type) => {
      state.openNode(type);
      state.next(node.children);
      state.closeNode();
    },
  },
  // Written by the toggle around it, as part of its first line.
  toMarkdown: { match: (node) => node.type.name === "toggle_title", runner: () => {} },
}));

/** On the page the title is a plain line: `<summary>` only means something inside `<details>`. */
export const toggleTitleView = $view(toggleTitleSchema.node, () => () => {
  const dom = document.createElement("div");
  dom.className = "kasten-toggle-title";
  return { dom, contentDOM: dom };
});

export const toggleSchema = $nodeSchema("toggle", () => ({
  group: "block",
  content: "toggle_title block+",
  defining: true,
  attrs: { open: { default: false } },
  parseDOM: [{ tag: "details", getAttrs: (dom) => ({ open: (dom as HTMLElement).hasAttribute("open") }) }],
  toDOM: (node) => ["details", node.attrs.open ? { open: "" } : {}, 0],
  parseMarkdown: {
    match: (node) => node.type === "toggle",
    runner: (state, node, type) => {
      state.openNode(type, { open: node.open });
      state.next(node.children);
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "toggle",
    runner: (state, node) => {
      const title = titleIn(node);
      state.openNode("toggleHeader", undefined, { open: node.attrs.open });
      if (title) state.next(title.content);
      state.closeNode();
      if (!isBlankBody(node)) state.next(node.content);
      state.addNode("html", undefined, "</details>");
    },
  },
}));

/** Puts the current block in the body of a new toggle. */
export const wrapInToggleCommand = $command("WrapInToggle", (ctx) => () => (state, dispatch) => {
  const { $from, $to } = state.selection;
  const range = $from.blockRange($to);
  if (!range) return false;
  const body = range.parent.content.cut(range.start - range.$from.start(range.depth), range.end - range.$from.start(range.depth));
  const toggle = toggleSchema.type(ctx).createChecked(null, body.addToStart(toggleTitleSchema.type(ctx).create()));
  dispatch?.(state.tr.replaceWith(range.start, range.end, toggle).scrollIntoView());
  return true;
});
