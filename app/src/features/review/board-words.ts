// What a change did to a whiteboard, in words: its file is JSON, which says
// little line by line.

import { withoutPageEnding } from "../../lib/vault/note-name";
import { count } from "./words";

type Item = Record<string, unknown> & { id?: unknown };

interface Board {
  title: string;
  nodes: Map<string, Item>;
  edges: Map<string, Item>;
}

/** Names said at most; the rest are counted. */
const MOST = 3;

const byId = (list: unknown): Map<string, Item> => new Map((Array.isArray(list) ? (list as Item[]) : []).filter((n) => n && typeof n === "object").map((n) => [String(n.id), n]));

function read(text: string | null): Board | null {
  if (text === null) return { title: "", nodes: new Map(), edges: new Map() };
  try {
    const doc = JSON.parse(text.trim() || "{}") as Record<string, unknown>;
    return { title: String((doc["x-kasten"] as { title?: string } | undefined)?.title ?? ""), nodes: byId(doc.nodes), edges: byId(doc.edges) };
  } catch {
    return null;
  }
}

const words = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();

function nameOf(node: Item): string {
  const file = words(node.file);
  const name = file ? withoutPageEnding(file.slice(file.lastIndexOf("/") + 1)) : words(node.label) || words(node.text) || words(node.url) || "an empty card";
  return `“${name.length > 40 ? `${name.slice(0, 39)}…` : name}”`;
}

function listed(nodes: Item[], what: string): string {
  if (nodes.length > MOST) return `${count(nodes.length, what)}: ${nodes.slice(0, MOST).map(nameOf).join(", ")} and ${nodes.length - MOST} more`;
  return nodes.map(nameOf).join(", ");
}

const PLACE = ["x", "y", "width", "height"];
const without = (node: Item, keys: readonly string[]) => JSON.stringify(Object.entries(node).filter(([key]) => !keys.includes(key)).sort(([a], [b]) => (a < b ? -1 : 1)));

/** One sentence for each kind of change; null when a version cannot be read. */
export function boardChangeWords(before: string | null, after: string | null): string[] | null {
  if (after === null) return ["The whiteboard was removed."];
  const [a, b] = [read(before), read(after)];
  if (!a || !b) return null;
  const added = [...b.nodes].filter(([id]) => !a.nodes.has(id)).map(([, n]) => n);
  const gone = [...a.nodes].filter(([id]) => !b.nodes.has(id)).map(([, n]) => n);
  const both = [...b.nodes].flatMap(([id, n]) => (a.nodes.has(id) ? [[a.nodes.get(id)!, n] as const] : []));
  const edited = both.filter(([x, y]) => without(x, PLACE) !== without(y, PLACE)).map(([, n]) => n);
  const moved = both.filter(([x, y]) => PLACE.some((key) => x[key] !== y[key])).length;
  const joined = [...b.edges.keys()].filter((id) => !a.edges.has(id)).length;
  const parted = [...a.edges.keys()].filter((id) => !b.edges.has(id)).length;
  const out = [
    before !== null && a.title !== b.title && b.title && `Renamed to “${b.title}”.`,
    added.length > 0 && `Added ${listed(added, "item")}.`,
    gone.length > 0 && `Removed ${listed(gone, "item")}.`,
    edited.length > 0 && `Changed ${listed(edited, "item")}.`,
    moved > 0 && `Moved or resized ${count(moved, "item")}.`,
    joined > 0 && `Connected ${count(joined, "pair")}.`,
    parted > 0 && `Took away ${count(parted, "connection")}.`,
  ].filter((line): line is string => Boolean(line));
  return out.length ? out : [before === null ? "An empty whiteboard." : "Nothing on the whiteboard looks different."];
}
