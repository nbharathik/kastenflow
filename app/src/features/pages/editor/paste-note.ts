// What the open note is told of a large paste while it goes in (paste-big.ts):
// the blocks that landed, with their Markdown, and what is still to come. A
// save at any moment then has all of it (markdown/arrivals.ts).

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import type { Arrival, Arrivals, Rest } from "../markdown/arrivals";
import { topLevel } from "./milkdown-codec";
import type { Feed, Part } from "./paste-feed";

/** A paste as the note knows it. */
export interface Told {
  readonly feed: Feed;
  /** Null while its blocks are saved like anything typed. */
  arrival: Arrival<Node> | null;
  /** The blocks that landed last and the note was not told of, because they are written together with the next ones: as they landed. */
  waiting: readonly Node[];
  /** The last block the note was told of, as it was then: the next part may go on with it. */
  last: Node | null;
}

export const untold = (feed: Feed): Told => ({ feed, arrival: null, waiting: [], last: null });

const notes = new WeakMap<EditorView, Arrivals<Node>>();
/** The note that is open in `view`, which hears of the pastes into it. */
export const hearsPastes = (view: EditorView, note: Arrivals<Node>): void => void notes.set(view, note);

/** Tells the note of the blocks that just went in between `from` and `to`, and how to write what is still to come while `coming`. */
export function tellNote(view: EditorView, told: Told, place: { from: number; seam: number; to: number }, coming: () => boolean): void {
  const { doc } = view.state;
  const $seam = doc.resolve(place.seam);
  if ($seam.depth > 0) return;
  const { feed } = told;
  const nodes = topLevel(doc);
  const seam = $seam.index();
  const at = { from: doc.resolve(place.from).index(0), whole: seam - feed.open, seam, to: doc.resolve(place.to).indexAfter(0) };
  told.waiting = nodes.slice(at.whole, seam);
  told.arrival = notes.get(view)?.begin(nodes, at, () => (coming() ? restOf(told) : []), { first: feed.first.own, last: feed.last.own }) ?? null;
  told.last = $seam.nodeBefore;
}

/** What is still to come. A block that is there in part is in it whole: with what landed of it as it did, and the rest of its rows. */
function restOf({ feed, waiting }: Told): Rest<Node>[] {
  const [first, ...others] = feed.rest();
  if (!first || waiting.length === 0) return first ? [first, ...others] : [];
  const [more] = feed.left();
  const part = waiting.at(-1)!;
  const whole = first.nodes[waiting.length - 1];
  const rows = more?.joins ? more.nodes[0]!.content : null;
  // Its start went into the line it was pasted in: then its Markdown is not that of what stands there.
  if (!rows || !whole || part.childCount + rows.childCount !== whole.childCount || part.firstChild!.textContent !== whole.firstChild!.textContent) return [first, ...others];
  return [{ ...first, nodes: [...waiting.slice(0, -1), part.copy(part.content.append(rows)), ...first.nodes.slice(waiting.length)] }, ...others];
}

/** Hands the note the blocks that landed before the seam, with their own Markdown. `grown` is the block the first of them went on
 * with, as it was before. */
export function landed(view: EditorView, told: Told, part: Part, grown: Node | null, seam: number | null): void {
  const note = notes.get(view);
  if (!told.arrival || !note || seam === null) return;
  const { doc } = view.state;
  const $seam = doc.resolve(seam);
  const [news, waits] = [told.waiting.length + part.nodes.length - (grown && !part.own ? 1 : 0), told.feed.open];
  const at = $seam.index();
  const all = $seam.depth > 0 ? [] : topLevel(doc);
  const same = told.waiting.every((node, i, { length }) => node.eq(i === length - 1 && grown ? grown : (all[at - news + i] ?? node)));
  // What somebody wrote in them meanwhile is not what landed: a save sees by that that they changed.
  told.waiting = same ? all.slice(Math.max(0, at - waits), at) : withPart(told.waiting, part, grown !== null).slice(-waits || Infinity);
  if (!part.own && news === waits) return;
  const nodes = all.slice(Math.max(0, at - news), at - waits);
  const { last } = told;
  // Somebody wrote in the list this part goes on with: the note is told what was pasted, so that a save sees what is new in it.
  if (part.own && grown && last && nodes[0] && !grown.eq(last)) nodes[0] = last.copy(last.content.append(part.nodes[0]!.content));
  told.last = nodes.at(-1) ?? last;
  if (!note.land(told.arrival, nodes, part.own, grown !== null && part.own !== null)) forget(view, told);
}

/** `nodes` with the blocks of `part` after them, of which the first may be more of the last one. */
function withPart(nodes: readonly Node[], { nodes: [first, ...others] }: Part, joins: boolean): readonly Node[] {
  const last = nodes.at(-1);
  if (!first || !last || !joins) return [...nodes, ...(first ? [first] : []), ...others];
  return [...nodes.slice(0, -1), last.copy(last.content.append(first.content)), ...others];
}

/** The note treats what is still to come like anything typed. */
export function forget(view: EditorView, told: Told): void {
  if (told.arrival) notes.get(view)?.end(told.arrival);
  told.arrival = null;
}
