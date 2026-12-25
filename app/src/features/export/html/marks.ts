// Small signs put into a page's tree before it is written, which come out as elements the tree has no word for: a comment's number after
// the words it is about, and places where a very long word in a table may break. Each is a character no text uses (private use).

import { plainText, type Block, type Inline, type Page } from "@kastenflow/web-viewer/render";

import type { ExportComment } from "../types";

const OPEN = "\uE0F0";
const CLOSE = "\uE0F1";
const BREAK = "\uE0F2";

type Text = Extract<Inline, { type: "text" }>;

/** Every run of inline text in reading order, with the heading it stands under. */
function* runsOf(blocks: readonly Block[], under: { heading: string } = { heading: "" }): Generator<{ nodes: Inline[]; heading: string }> {
  for (const block of blocks) {
    if (block.type === "heading") under.heading = block.text;
    if (block.type === "paragraph" || block.type === "heading") yield { nodes: block.children, heading: under.heading };
    else if (block.type === "table") for (const row of [block.head, ...block.rows]) for (const nodes of row) yield { nodes, heading: under.heading };
    else if (block.type === "columns") for (const column of block.columns) yield* runsOf(column, under);
    else if (block.type === "list") for (const item of block.items) yield* runsOf(item.children, under);
    else if (block.type === "toggle" || block.type === "callout") {
      yield { nodes: block.type === "toggle" ? block.summary : block.title, heading: under.heading };
      yield* runsOf(block.children, under);
    } else if (block.type === "quote") yield* runsOf(block.children, under);
  }
}

/** Puts `sign` after the character at `at` of what `nodes` read. */
function insertAt(nodes: Inline[], at: number, sign: string): void {
  let from = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const length = plainText([node]).length;
    if (at <= from + length) {
      if (node.type === "text") node.text = node.text.slice(0, at - from) + sign + node.text.slice(at - from);
      else if ("children" in node && node.type !== "link") insertAt(node.children, at - from, sign);
      // After a link, a formula or code: a sign inside one would not be read.
      else nodes.splice(i + 1, 0, { type: "text", text: sign });
      return;
    }
    from += length;
  }
  nodes.push({ type: "text", text: sign });
}

/** The page with a sign after the words each comment is about, and a break allowed in the long words of its tables. The page given is left as it is. */
export function marked(page: Page, comments: readonly ExportComment[], breaks: boolean): Page {
  if (comments.length === 0 && !breaks) return page;
  const copy = structuredClone(page);
  const runs = [...runsOf(copy.blocks), ...copy.footnotes.flatMap((n) => [...runsOf(n.children)])];
  comments.forEach((comment, i) => {
    const quote = comment.quote.trim();
    if (!quote) return;
    // Numbers put in before are not in the words that were quoted.
    const read = (nodes: Inline[]) => plainText(nodes);
    const place = (run: { nodes: Inline[] }) => foundAt(read(run.nodes), quote);
    const section = comment.section.trim().toLowerCase();
    const run = runs.find((r) => r.heading.trim().toLowerCase() === section && place(r) !== null) ?? runs.find((r) => place(r) !== null);
    if (run) insertAt(run.nodes, place(run)!, `${OPEN}${i + 1}${CLOSE}`);
  });
  if (breaks) breakLongWords(copy.blocks);
  return copy;
}

const SIGN = new RegExp(`${OPEN}\\d+${CLOSE}`, "g");

/** Where `quote` ends in `text`, whose signs are passed over; null when it is not there. */
function foundAt(text: string, quote: string): number | null {
  const bare = text.replace(SIGN, "");
  const start = bare.indexOf(quote);
  if (start < 0) return null;
  let left = start + quote.length;
  let at = 0;
  while (at < text.length) {
    if (text[at] === OPEN) at = text.indexOf(CLOSE, at) + 1;
    else if (left === 0) break;
    else {
      left--;
      at++;
    }
  }
  return at;
}

/** Words longer than this may break in a table on paper, where nothing can be scrolled. */
const LONG = 24;

function breakLongWords(blocks: readonly Block[]): void {
  const long = new RegExp(`[^\\s${OPEN}${CLOSE}]{${LONG + 1},}`, "g");
  const inline = (nodes: Inline[]): void => {
    for (const node of nodes) {
      if (node.type === "text" || node.type === "code") (node as Text).text = node.text.replace(long, (word) => word.replace(/[^]{12}(?=[^]{4})/g, `$&${BREAK}`));
      else if ("children" in node) inline(node.children);
    }
  };
  for (const block of blocks) {
    if (block.type === "table") [block.head, ...block.rows].forEach((row) => row.forEach(inline));
    else if (block.type === "columns") block.columns.forEach(breakLongWords);
    else if (block.type === "list") block.items.forEach((item) => breakLongWords(item.children));
    else if (block.type === "quote" || block.type === "callout" || block.type === "toggle") breakLongWords(block.children);
  }
}

/** The signs as elements. `ids` is what the page's ids begin with. */
export const signsToHtml = (html: string, ids: string): string =>
  html.replace(new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g"), (_, n: string) => `<sup class="comment-ref" id="${ids}cr-${n}"><a href="#${ids}c-${n}">${n}</a></sup>`).replaceAll(BREAK, "<wbr>");

/** Which comments have a sign in `html`. */
export const signsIn = (html: string): Set<number> => new Set([...html.matchAll(new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g"))].map((m) => Number(m[1])));
