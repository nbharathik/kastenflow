// The title of a toggle or a callout is a line of real text: it wraps, and
// holds links, formatting and formulas like any other. In the file it is one
// line inside the block's own first line (`<summary>…</summary>`, `[!tip] …`),
// written as Markdown there, so it is read and written here, once for both.

import type { Node } from "@milkdown/kit/prose/model";

import type { RemarkProcessor } from "../remark-context";
import { groupHtmlPairs, type HtmlPair } from "./inline-html";
import { eachParent, type MdNode } from "./mdast";

const TITLES = new Set(["toggle_title", "callout_title"]);

export const isTitle = (node: Node): boolean => TITLES.has(node.type.name);

/** The title a toggle or callout holds, or null. */
export const titleIn = (node: Node): Node | null => (node.firstChild && isTitle(node.firstChild) ? node.firstChild : null);

/** Whether a toggle or callout holds nothing but its title and one empty line. */
export function isBlankBody(node: Node): boolean {
  const body = node.lastChild;
  return node.childCount === (titleIn(node) ? 2 : 1) && body?.type.name === "paragraph" && body.content.size === 0;
}

/** Tags other apps write in a title, as the formatting they are. */
const TAGS: Record<string, string> = { b: "strong", strong: "strong", i: "emphasis", em: "emphasis", s: "delete", del: "delete", strike: "delete", code: "inlineCode", mark: "highlight" };

const TAG_PAIRS: HtmlPair<{ type: string }>[] = Object.entries(TAGS).map(([tag, type]) => ({
  open: (html) => (new RegExp(`^<${tag}>$`, "i").test(html) ? { type } : null),
  nests: (html) => new RegExp(`^<${tag}>$`, "i").test(html),
  close: (html) => new RegExp(`^</${tag}\\s*>$`, "i").test(html),
  build: (_info, children) => (type === "inlineCode" ? { type, value: children.map((c) => c.value ?? "").join("") } : { type, children }),
}));

/** Text put before a title while it is read, so that `1. Plan` or `# Plan` is no list or heading. */
export const TITLE_GUARD = ". ";

function dropPositions(node: MdNode): void {
  delete node.position;
  node.children?.forEach(dropPositions);
}

/** A title's text as inline Markdown. Read by the same steps as the page, so links, formulas and colours work in it. */
export function inlineMarkdown(processor: RemarkProcessor, text: string): MdNode[] {
  const line = text.replace(/\s*\r?\n\s*/g, " ").trim();
  if (line === "") return [];
  const plain = [{ type: "text", value: line }];
  // Letters, digits and plain punctuation need no reading: most titles.
  if (/^[\p{L}\p{N} ,.?'’()/-]*$/u.test(line) && !/www\.|@/i.test(line)) return plain;
  const source = TITLE_GUARD + line;
  const tree = processor.runSync(processor.parse(source), source) as MdNode;
  const first = tree.children?.length === 1 ? tree.children[0] : undefined;
  if (first?.type !== "paragraph" || first.children?.[0]?.type !== "text" || !first.children[0].value?.startsWith(TITLE_GUARD)) return plain;
  const [lead, ...rest] = first.children;
  const kids = lead!.value === TITLE_GUARD ? rest : [{ ...lead!, value: lead!.value!.slice(TITLE_GUARD.length) }, ...rest];
  const holder: MdNode = { type: "paragraph", children: kids };
  eachParent(holder, (parent) => {
    if (parent.children.some((child) => child.type === "html")) for (const pair of TAG_PAIRS) parent.children = groupHtmlPairs(parent.children, pair);
  });
  // They point into the title's own text, not into the page's.
  for (const kid of holder.children!) dropPositions(kid);
  return holder.children!;
}

interface PhrasingState {
  enter(name: string): () => void;
  containerPhrasing(node: MdNode, info: Record<string, unknown>): string;
}

/** A title's inline nodes as one line of Markdown, standing between `before` and `after`. */
export function titleMarkdown(node: MdNode, state: PhrasingState, info: unknown, before: string, after: string): string {
  const exit = state.enter("phrasing");
  const text = state.containerPhrasing(node, { ...(info as Record<string, unknown>), before, after });
  exit();
  return text.replace(/\\?\r?\n/g, " ").trim();
}
