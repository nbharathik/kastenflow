// Blocks and marks that Markdown lacks are written as HTML around ordinary
// Markdown: `<u>…</u>`, `<details>…</details>`, `<!-- columns -->…`. The parser
// gives the tags as siblings of what lies between them; these find which
// belong together, in one pass however many there are.

import type { Md } from "./markdown";

export interface Pair {
  start: number;
  end: number;
}

/** The pairs among `nodes`, by the index of their opening tag. `open` and `close` say what a tag is. */
export function pairsOf(nodes: readonly Md[], open: (html: string) => boolean, close: (html: string) => boolean): Map<number, number> {
  const pairs = new Map<number, number>();
  const waiting: number[] = [];
  nodes.forEach((node, i) => {
    if (node.type !== "html") return;
    const html = (node.value ?? "").trim();
    if (open(html)) waiting.push(i);
    else if (close(html) && waiting.length > 0) pairs.set(waiting.pop()!, i);
  });
  return pairs;
}

// ---- Toggles -------------------------------------------------------------

const DETAILS = /^<details(\s+open)?\s*>\s*(?:<summary>([\s\S]*?)<\/summary>)?$/i;
const SUMMARY = /^<summary>([\s\S]*?)<\/summary>$/i;

export interface Toggle extends Pair {
  /** Index of the first block inside. */
  body: number;
  open: boolean;
  summary: string;
}

/** The outermost toggles among sibling blocks. A `<details>` that never closes is not one. */
export function togglesOf(nodes: readonly Md[]): Toggle[] {
  const pairs = pairsOf(
    nodes,
    (html) => DETAILS.test(html),
    (html) => /^<\/details>$/i.test(html),
  );
  const out: Toggle[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const end = pairs.get(i);
    if (end === undefined) continue;
    const match = DETAILS.exec((nodes[i]!.value ?? "").trim())!;
    const next = nodes[i + 1];
    const apart = match[2] === undefined && next?.type === "html" ? SUMMARY.exec((next.value ?? "").trim()) : null;
    out.push({ start: i, end, body: apart ? i + 2 : i + 1, open: match[1] !== undefined, summary: match[2] ?? apart?.[1] ?? "" });
    i = end;
  }
  return out;
}

// ---- Views of pages ------------------------------------------------------

const VIEW = /^<!--[ \t]*view[ \t]+(?:list|table|gallery|kanban|board)(?:[ \t]+(\{.*\}))?[ \t]*-->$/i;
const VIEW_END = /^<!--[ \t]*\/view[ \t]*-->$/i;

export interface PagesView extends Pair {
  /** "" for one without a name. */
  name: string;
}

/** The views of pages among sibling blocks: two comments with one list of links, or nothing, between them. */
export function viewsOf(nodes: readonly Md[]): PagesView[] {
  const out: PagesView[] = [];
  const html = (node: Md | undefined) => (node?.type === "html" ? (node.value ?? "").trim() : "");
  for (let i = 0; i < nodes.length; i++) {
    const opener = VIEW.exec(html(nodes[i]));
    if (!opener) continue;
    const list = nodes[i + 1];
    const linked = list?.type === "list" && !list.ordered && (list.children ?? []).every((item) => item.children?.[0]?.children?.[0]?.type === "wikiLink");
    const end = linked ? i + 2 : i + 1;
    if (!VIEW_END.test(html(nodes[end]))) continue;
    const name = nameIn(opener[1]);
    // Settings that cannot be read make no view: the comments show as they are written.
    if (name === null) continue;
    out.push({ start: i, end, name });
    i = end;
  }
  return out;
}

function nameIn(settings: string | undefined): string | null {
  try {
    const { name } = JSON.parse(settings ?? "{}") as { name?: unknown };
    return typeof name === "string" ? name.trim() : "";
  } catch {
    return null;
  }
}

// ---- Columns -------------------------------------------------------------

const COLUMNS = /^<!--\s*columns(?:\s+(\d+(?:\s*\/\s*\d+)*))?\s*-->$/i;
const COLUMN = /^<!--\s*column\s*-->$/i;

export interface Columns extends Pair {
  /** Indices of the markers between the columns. */
  cuts: number[];
  widths: number[];
}

/** The columns among a page's own blocks. They do not nest: markers inside a column are plain comments. */
export function columnsOf(nodes: readonly Md[]): Columns[] {
  const pairs = pairsOf(
    nodes,
    (html) => COLUMNS.test(html),
    (html) => /^<!--\s*\/columns\s*-->$/i.test(html),
  );
  const out: Columns[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const end = pairs.get(i);
    if (end === undefined) continue;
    const cuts: number[] = [];
    for (let j = i + 1; j < end; j++) {
      // Past a nested block whole: its markers are its own.
      const inner = pairs.get(j);
      if (inner !== undefined) j = inner;
      else if (nodes[j]!.type === "html" && COLUMN.test((nodes[j]!.value ?? "").trim())) cuts.push(j);
    }
    const ratio = COLUMNS.exec((nodes[i]!.value ?? "").trim())?.[1] ?? "";
    out.push({ start: i, end, cuts, widths: ratio ? ratio.split("/").map(Number) : [] });
    i = end;
  }
  return out;
}
