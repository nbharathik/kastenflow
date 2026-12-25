// What of an undo still holds. A step remembers what its batch left of every
// thing its undo touches (`leftOn`). Whatever is not like that any more was
// changed since by somebody else (an assistant, another app, the page a map
// follows), because the person's own later steps are undone first. It is left
// alone and named, and the rest is undone (`stillMine`).

import type { BoardChange, BoardEdge, BoardNode } from "../../../../lib/vault/types";
import type { BoardDoc } from "./apply";
import { firstLine } from "./outline-export";
import { sameRecord } from "./reconcile";

type Item = BoardNode | BoardEdge;

/** What a batch left behind: each thing its undo touches, null for one that was off the board then. */
export interface Left {
  items: ReadonlyMap<string, Item | null>;
  source: BoardDoc["source"];
}

/** A thing an undo leaves alone. */
export interface Kept {
  /** What a person calls it, in quotes when it has words of its own. */
  name: string;
  /** Whether it is off the board by now, rather than changed. */
  gone: boolean;
}

const itemsOf = (doc: BoardDoc): Map<string, Item> => new Map([...doc.nodes, ...doc.edges].map((item) => [item.id, item]));
const isEdge = (item: Item): item is BoardEdge => "from" in item;

/** The fields a change sets; null when it is about whole things. */
function fieldsOf(change: BoardChange): string[] | null {
  switch (change.kind) {
    case "place":
      return change.width === undefined && change.height === undefined ? ["x", "y"] : ["x", "y", "width", "height"];
    case "text":
      return ["text", "label", "url"];
    case "color":
      return ["color"];
    case "reshape":
      return ["shape"];
    case "card_size":
      return ["size"];
    case "collapse":
      return ["collapsed"];
    case "lock":
      return ["locked"];
    case "edge":
    case "line":
      return Object.keys(change).filter((key) => key !== "kind" && key !== "id");
    default:
      return null;
  }
}

/** The things a change names. */
function idsOf(change: BoardChange): string[] {
  // It names every node on the board, and changes nothing of them.
  if (change.kind === "stack") return [];
  if ("ids" in change) return change.ids;
  if (change.kind === "swap") return change.nodes.map((item) => String(item.id));
  if (change.kind === "restore") return [...change.nodes, ...change.edges].map((item) => String(item.id));
  return "id" in change ? [change.id] : [];
}

/** The nodes a batch takes off the board. */
const takenOff = (changes: readonly BoardChange[]) => new Set(changes.flatMap((change) => (change.kind === "remove" ? change.ids : [])));

/** What `doc` has of everything `changes`, an undo, will touch. */
export function leftOn(doc: BoardDoc, changes: readonly BoardChange[]): Left {
  const found = itemsOf(doc);
  const items = new Map<string, Item | null>();
  for (const id of changes.flatMap(idsOf)) items.set(id, found.get(id) ?? null);
  // Taking a thing off takes its connections with it.
  const off = takenOff(changes);
  for (const edge of doc.edges) if (off.has(edge.from) || off.has(edge.to)) items.set(edge.id, edge);
  // A note that comes back may have had another card here all along.
  const files = new Set(changes.flatMap((change) => (change.kind === "restore" ? change.nodes.map((node) => node.file) : [])));
  for (const node of doc.nodes) if (node.kind === "file" && files.has(node.file)) items.set(node.id, node);
  return { items, source: doc.source };
}

const COLOUR = /^([1-6]|#[0-9a-f]{6})$/i;
const ADDRESS = /^https?:\/\/\s*\S/i;

/** Whether the core takes a change with this value. A board from another app may have a colour by name, an address that is not the
 * web's or a thing without a size: they can be changed here, but not set back. */
export function settable(change: BoardChange, { items }: Left): boolean {
  if (change.kind === "color" || change.kind === "edge") return !change.color || COLOUR.test(change.color.trim());
  if (change.kind === "place") return (change.width ?? 1) >= 1 && (change.height ?? 1) >= 1;
  if (change.kind !== "text") return true;
  const item = items.get(change.id);
  return !item || !("url" in item) || ADDRESS.test(change.text.trim());
}

/** What a card takes from its note. Renaming the note is not a change to the card. */
const OF_THE_NOTE = ["file", "title", "missing"];

function same(a: Item, b: Item, fields: readonly string[] | null): boolean {
  if (a === b) return true;
  const part = (item: Item) => Object.fromEntries(Object.entries(item).filter(([key]) => (fields ? fields.includes(key) : !OF_THE_NOTE.includes(key))));
  return sameRecord(part(a), part(b));
}

const sameSource = (a: BoardDoc["source"], b: BoardDoc["source"]) => a === b || (a !== undefined && b !== undefined && sameRecord(a, b));

/** What two batches left that undo as one, the later of them last. */
export const leftBoth = (first: Left, then: Left): Left => ({ items: new Map([...first.items, ...then.items]), source: then.source });

/** Whether nobody changed any of it since. */
export function asLeft(doc: BoardDoc, left: Left): boolean {
  const items = itemsOf(doc);
  return sameSource(doc.source, left.source) && [...left.items].every(([id, was]) => (was ? items.has(id) && same(was, items.get(id)!, null) : !items.has(id)));
}

/** The most of a thing's words that a notice names it by. */
const NAME = 40;

/** What a person calls a thing on the board. */
function nameOf(item: Item): string {
  const words = firstLine((isEdge(item) ? item.label : (item.title ?? item.label ?? item.text ?? item.url)) ?? "").replace(/^(#{1,6}|[-*+>])\s+/, "");
  if (words) return `“${words.length > NAME ? `${words.slice(0, NAME).trimEnd()}…` : words}”`;
  if (isEdge(item)) return "a connection";
  if (item.kind === "group") return "a section";
  return item.draw ? "a drawing" : "a sticky";
}

/** The part of `changes`, an undo, that still holds on `now`, and what it leaves alone; `left` is what its batch left behind. */
export function stillMine(now: BoardDoc, changes: readonly BoardChange[], left: Left): { changes: BoardChange[]; kept: Kept[] } {
  const items = itemsOf(now);
  const kept = new Map<string, Kept>();
  const keep = (id: string, item: Item, gone = false) => void (kept.has(id) || kept.set(id, { name: nameOf(item), gone }));
  /** What is on the board as the undo goes along. */
  const there = new Set(items.keys());
  /** What it would take off that is off already. */
  const off = new Map<string, Kept>();

  /** Whether the thing is there and not as it was left, in these fields. */
  const changed = (id: string, fields: readonly string[] | null) => {
    const is = items.get(id);
    const was = left.items.get(id);
    return is !== undefined && !(was && same(was, is, fields));
  };
  // Decided first: what is to be taken off and was changed or connected since stays whole, with all else the undo would do to it.
  const taken = takenOff(changes);
  const joined = new Set<string>();
  for (const edge of now.edges) if ((taken.has(edge.from) || taken.has(edge.to)) && changed(edge.id, null)) joined.add(edge.from).add(edge.to);
  const stays = new Set([...taken].filter((id) => items.has(id) && (joined.has(id) || changed(id, null))));
  for (const id of stays) keep(id, items.get(id)!);

  /** Whether a change to this thing still holds. */
  const holds = (id: string, fields: readonly string[] | null): boolean => {
    const is = items.get(id);
    const was = left.items.get(id);
    if (stays.has(id)) return false;
    if (is && changed(id, fields)) keep(id, is);
    else if (!is && was) keep(id, was, true);
    // Off the board when the step was made: there only if this undo brought it back.
    else return there.has(id);
    return false;
  };
  /** Whether this thing is to be taken off still. */
  const goes = (id: string): boolean => {
    const is = items.get(id);
    const was = left.items.get(id);
    if (!is && was) off.set(id, { name: nameOf(was), gone: true });
    // A connection made together with a thing that stays, stays with it.
    if (stays.has(id) || (is && isEdge(is) && (stays.has(is.from) || stays.has(is.to)))) return false;
    if (!changed(id, null)) return there.has(id);
    keep(id, is!);
    return false;
  };
  /** Cards that came since, by their note: a note has one on a board. */
  const cards = new Map(now.nodes.filter((node) => node.kind === "file" && !left.items.has(node.id)).map((node) => [node.file as unknown, node]));

  const out: BoardChange[] = [];
  for (const change of changes) {
    if (change.kind === "restore") {
      const nodes = change.nodes.filter((node) => {
        const id = String(node.id);
        const again = items.get(id) ?? (node.type === "file" ? cards.get(node.file) : undefined);
        if (again) keep(again.id, again);
        if (again || there.has(id)) return false;
        there.add(id);
        return true;
      });
      const edges = change.edges.filter((edge) => !there.has(String(edge.id)) && there.has(String(edge.fromNode)) && there.has(String(edge.toNode)));
      for (const edge of edges) there.add(String(edge.id));
      if (nodes.length + edges.length > 0) out.push({ ...change, nodes, edges });
    } else if (change.kind === "swap") {
      const nodes = change.nodes.filter((node) => holds(String(node.id), null));
      const back = new Set(nodes.map((node) => node.id));
      // The note of a card that stays, stays.
      const mine = new Set(now.nodes.filter((node) => back.has(node.id)).map((node) => node.file));
      if (nodes.length > 0) out.push({ ...change, nodes, ...(change.made ? { made: change.made.filter((note) => mine.has(note.path)) } : {}) });
    } else if (change.kind === "stack") {
      const ids = change.ids.filter((id) => there.has(id));
      if (ids.length > 0) out.push({ ...change, ids });
    } else if (change.kind === "source") {
      if (sameSource(now.source, left.source)) out.push(change);
      else kept.set("", { name: "the page it follows", gone: false });
    } else if ("ids" in change) {
      const fields = fieldsOf(change);
      const ids = change.ids.filter((id) => (fields ? holds(id, fields) : goes(id)));
      if (ids.length > 0) out.push({ ...change, ids });
    } else if (!("id" in change) || holds(change.id, fieldsOf(change))) out.push(change);
  }
  // Nothing left to do because it is done already is said as well, or the key would seem to do nothing.
  return { changes: out, kept: [...(out.length + kept.size > 0 ? kept : off).values()] };
}

/** What is said after a step back (or forward) that left things alone; null when there is nothing to say. */
export function leftAlone(step: "Undone" | "Redone", kept: readonly Kept[], did: boolean): string | null {
  if (kept.length === 0) return null;
  const one = kept.length === 1;
  const gone = kept.every((thing) => thing.gone);
  const since = `${one ? kept[0]!.name : `${kept.length} things`} ${one ? "was" : "were"} ${gone ? "deleted" : "changed"} since`;
  const stay = one ? "so it stays as it is" : "so they stay as they are";
  if (did) return `${step}, but ${since}${gone ? "" : `, ${stay}`}`;
  return `${since[0]!.toUpperCase()}${since.slice(1)}, ${gone ? `so there is nothing to ${step === "Undone" ? "undo" : "redo"}` : stay}`;
}
