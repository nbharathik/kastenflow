// A view in a page (features/pages-view/form.ts says its form) is, in the
// Markdown tree, a comment, a list and a comment beside each other.
// `findPagesViews` pairs them up, for the remark transform here and for the
// lossless layer's block ranges (so the whole view is one unit). It stands
// where a page's own blocks do: at the top, in a column, a toggle or a callout.
// Anywhere else, and whenever its text is not exactly a view, the comments and
// the list stay ordinary blocks.

import { $remark } from "@milkdown/kit/utils";

import { isViewCloser, isViewOpener, readForm } from "../../../pages-view/form";
import { htmlBlockValue, type MdNode } from "../blocks/mdast";

export interface PagesViewSpan {
  /** Index of the opening comment. */
  start: number;
  /** Index of the closing comment. */
  end: number;
  /** The view's own text. */
  source: string;
}

/** What holds a page's own blocks. A list item or a quote does not. */
const HOLDERS = new Set(["root", "columns", "column", "toggle", "callout"]);

/** `text`, from the middle of a page, without the `>` that `depth` callouts around it put before each line; null when a line lacks one. */
function withoutQuotes(text: string, depth: number): string | null {
  if (depth === 0) return text;
  const mark = new RegExp(`^(?: {0,3}>[ \\t]?){${depth}}`);
  const lines = text.split("\n");
  if (lines.slice(1).some((line) => !mark.test(line))) return null;
  return lines.map((line, i) => (i === 0 ? line : line.replace(mark, ""))).join("\n");
}

/** The views among sibling blocks. `src` is the text the blocks' places are in; `quotes` is how many callouts are around them. */
export function findPagesViews(children: readonly MdNode[], src: string, quotes = 0): PagesViewSpan[] {
  const spans: PagesViewSpan[] = [];
  for (let i = 0; i + 1 < children.length; i++) {
    const opener = htmlBlockValue(children[i]!);
    if (opener === null || !isViewOpener(opener)) continue;
    const end = children[i + 1]!.type === "list" ? i + 2 : i + 1;
    const closer = children[end] && htmlBlockValue(children[end]);
    if (!closer || !isViewCloser(closer)) continue;
    const from = children[i]!.position?.start.offset;
    const to = children[end]!.position?.end.offset;
    const source = from === undefined || to === undefined ? null : withoutQuotes(src.slice(from, to), quotes);
    if (source === null || !readForm(source)) continue;
    // The page's own line ends are put back when it is saved.
    spans.push({ start: i, end, source: source.replace(/\r\n/g, "\n") });
    i = end;
  }
  return spans;
}

function transform(parent: MdNode, src: string, quotes: number): void {
  if (!parent.children || !HOLDERS.has(parent.type)) return;
  const inside = quotes + (parent.type === "callout" ? 1 : 0);
  const spans = findPagesViews(parent.children, src, inside);
  if (spans.length > 0) {
    const children: MdNode[] = [];
    let k = 0;
    for (const { start, end, source } of spans) {
      const first = parent.children[start]!;
      const last = parent.children[end]!;
      children.push(...parent.children.slice(k, start), { type: "pagesView", source, position: { start: first.position!.start, end: last.position!.end } });
      k = end + 1;
    }
    parent.children = [...children, ...parent.children.slice(k)];
  }
  for (const child of parent.children) transform(child, src, inside);
}

/** After toggles, callouts and columns, so that each holds its blocks already. */
export const remarkPagesView = $remark("kastenPagesView", () => () => (tree: unknown, file: { value?: unknown }) => {
  const src = String(file.value ?? "");
  // Most pages have none.
  if (/<!--[ \t]*view[ \t]/i.test(src)) transform(tree as MdNode, src, 0);
});
