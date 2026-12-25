// A smart page in a page. Its view is a program in a sealed frame, and nothing outside may look into it, so there is no picture of it.
// What it shows is made of notes, though: its own text comes out whole, and the rows of every tag its view reads come out as tables.

import { readPage, type Block } from "@kastenflow/web-viewer/render";

import { inTauri } from "../../../lib/api";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { tauriAuthorBackend } from "../../smart/author/backend";
import { snapshotOf } from "../../smart/author/snapshot";
import { readView } from "../../tags/model";
import { titleOf } from "../../workspace/names";
import { noteAt } from "../../workspace/tree";
import { resolverFor } from "../collect/resolver";
import type { Still } from "../types";
import { readRows } from "./database-rows";
import { tableBlocks } from "./database-table";
import { bold, line, missing, quiet, said } from "./parts";
import type { StillContext, Thing } from "./registry";

/** Said wherever such a page stands, so nobody takes its words for all there is to see. */
const LIVE = "A smart page: its view is live, and is seen in the app.";
/** The tags whose rows are written at most. */
const MOST_TAGS = 4;

interface Query {
  tag: string;
  filter?: unknown;
  sort?: unknown;
}

/** One file of the page's folder; null in the browser preview, and when there is none. */
async function fileOf(page: string, name: string): Promise<string | null> {
  if (!inTauri()) return null;
  return tauriAuthorBackend.read(page, name).then(
    (file) => file.text,
    () => null,
  );
}

const isQuery = (value: unknown): value is Query => typeof value === "object" && value !== null && typeof (value as Query).tag === "string";

/** What the view was given while it was showing (`snapshot.ts`): the tags it asked for, with their filters. */
function asked(page: string): Query[] {
  return snapshotOf(page).flatMap(({ kind, args }) => {
    if (kind !== "query" && kind !== "watch") return [];
    const query = kind === "watch" && typeof args === "object" && args !== null && "query" in args ? args.query : args;
    return isQuery(query) ? [query] : [];
  });
}

/** The tags the page's files name in their queries: `tag: "paper"`, `tag: paper`. */
export function tagsIn(text: string): string[] {
  return [...text.matchAll(/(?:^|[\s{,(])["']?tag["']?\s*:\s*(?:"([^"\n]+)"|'([^'\n]+)'|([\p{L}\p{N}_/-]+)\s*$)/gmu)].map((found) => (found[1] ?? found[2] ?? found[3] ?? "").replace(/^#/, "")).filter(Boolean);
}

/** The one line of the manifest that says what the page is, when it has one. */
export function descriptionIn(manifest: string): string {
  const found = /^description:[ \t]*(?:"([^"\n]*)"|'([^'\n]*)'|([^\n#>|]*))/m.exec(manifest);
  return (found?.[1] ?? found?.[2] ?? found?.[3] ?? "").trim();
}

/** What is shown inside the page's own text is named: one live thing in another would never end. */
function named(blocks: readonly Block[]): Block[] {
  return blocks.map((block): Block => {
    switch (block.type) {
      case "embed":
        return line([{ type: "mention", target: block.target, label: block.label }]);
      case "quote":
      case "callout":
      case "toggle":
        return { ...block, children: named(block.children) };
      case "list":
        return { ...block, items: block.items.map((item) => ({ ...item, children: named(item.children) })) };
      case "columns":
        return { ...block, columns: block.columns.map(named) };
      default:
        return block;
    }
  });
}

async function tables(queries: readonly Query[], ctx: StillContext): Promise<Block[]> {
  const out: Block[] = [];
  const done = new Set<string>();
  for (const { tag, filter, sort } of queries) {
    const key = tag.toLowerCase();
    if (done.has(key) || done.size >= MOST_TAGS) continue;
    done.add(key);
    // A query's filter may leave out its test, which is then `is`.
    const filters = (Array.isArray(filter) ? filter : []).map((f: unknown) => (typeof f === "object" && f !== null ? { op: "is", ...f } : f));
    const view = readView({ name: tag, type: "table", filter: filters, sort }) ?? undefined;
    const rows = await readRows(ctx, tag, "", view);
    if (rows && rows.shown.length > 0) out.push(line([bold(`#${rows.tag}`)]), ...tableBlocks(rows));
  }
  return out;
}

/** What says in plain blocks what the page's view shows: a line about it, and the rows it reads. */
export async function viewOf(path: string, ctx: StillContext): Promise<{ about: string; before: Block[]; after: Block[] }> {
  const [manifest, index] = await Promise.all([fileOf(path, "smart.yaml"), fileOf(path, "index.html")]);
  const about = descriptionIn(manifest ?? "");
  const seen = asked(path);
  const queries = seen.length > 0 ? seen : [manifest, index].flatMap((text) => tagsIn(text ?? "")).map((tag) => ({ tag }));
  return { about, before: [...(about ? [said(about)] : []), line([quiet(LIVE)])], after: await tables(queries, ctx) };
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const path = thing.smart?.path ?? "";
  const note = noteAt(ctx.notes, path);
  if (!note) return missing("page", thing.label);
  const [read, { about, before, after }] = await Promise.all([ctx.client.read(path), viewOf(path, ctx)]);
  const resolver = resolverFor(note, ctx.notes, { decks: [], boards: [], diagrams: [], databases: [] }, () => null);
  const own = named(readPage(splitFrontmatter(read.text).body, resolver).blocks);
  const title = titleOf(note);
  const blocks = [...before, ...own, ...after];
  return { title: thing.part ? `${title} › ${thing.part}` : title, description: about || LIVE, blocks };
}
