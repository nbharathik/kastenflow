// A block the editor changed, said in the bytes it had: a table cell by cell, any
// other block line by line (markdown/restate.ts). What comes out is read back, and
// used only if it says what the page says. In a long list only the items around
// the change are looked at, so a letter typed in it stays quick.

import type { Node } from "@milkdown/kit/prose/model";

import type { Change } from "../markdown/codec";
import { itemStarts } from "../markdown/lines";
import { restate, WAYS } from "../markdown/restate";
import { sameContent } from "./content";
import { refineTable } from "./tables/refine";

type Write = (nodes: Node[]) => string;

export function refine({ source, was, now, written, parse }: Change<Node>, write: Write): string | null {
  const one = now.length === 1 && was.length === 1 ? { was: was[0]!, now: now[0]! } : null;
  if (one?.now.type.name === "table") {
    const table = refineTable(parse, source, one.now, written());
    if (table !== null) return table;
  }
  // Columns are written from their own source already, block by block (columns/write.ts).
  if (one?.now.type.name === "columns" && one.was.type === one.now.type) return null;
  // A view of pages holds its own text, which each change of it keeps but for what it changes.
  if (one?.now.type.name === "pages_view") return null;
  const part = one && changedItems(source, one.was, one.now);
  if (part) {
    const text = restated({ source: part.source, was: [part.was], now: [part.now], written: () => write([part.now]).trim(), parse }, write);
    if (text !== null) return part.before + text + part.after;
  }
  return restated({ source, was, now, written, parse }, write);
}

function restated({ source, was, now, written, parse }: Change<Node>, write: Write): string | null {
  const before = write([...was]).trim();
  const fresh = written();
  let want: Node[] | null = null;
  for (const way of WAYS) {
    try {
      const text = restate(source, before, fresh, way);
      const got = parse(text);
      if (text === fresh) return sameContent(got, now) ? text : null;
      // Some things cannot be said in Markdown at all: then what the editor writes is the measure.
      if (sameContent(got, now) || sameContent(got, (want ??= parse(fresh)))) return text;
    } catch {
      // Written as the editor spells it, then.
    }
  }
  return null;
}

const LONG = 12;

/** The items of a long list that changed, with one on each side, as a list of their own; null when that is most
 * of it, or when the numbers after them change too. */
function changedItems(source: string, was: Node, now: Node): { before: string; source: string; after: string; was: Node; now: Node } | null {
  if (was.firstChild?.type.name !== "list_item" || !was.sameMarkup(now) || was.childCount < LONG) return null;
  const least = Math.min(was.childCount, now.childCount);
  let start = 0;
  while (start < least && was.child(start).eq(now.child(start))) start++;
  let end = 0;
  while (end < least - start && was.child(was.childCount - 1 - end).eq(now.child(now.childCount - 1 - end))) end++;
  start = Math.max(0, start - 1);
  end = Math.max(0, end - 1);
  if (was.childCount - start - end > was.childCount / 2 || (was.type.name === "ordered_list" && was.childCount !== now.childCount)) return null;
  const starts = itemStarts(source);
  if (starts.length !== was.childCount) return null;
  const items = (list: Node) => {
    const attrs = "order" in list.attrs ? { ...list.attrs, order: Number(list.attrs.order) + start } : list.attrs;
    return list.type.create(attrs, Array.from({ length: list.childCount - start - end }, (_, i) => list.child(start + i)));
  };
  const from = starts[start]!;
  const text = source.slice(from, end > 0 ? starts[was.childCount - end]! : source.length);
  const own = text.trimEnd();
  return { before: source.slice(0, from), source: own, after: text.slice(own.length) + source.slice(from + text.length), was: items(was), now: items(now) };
}
