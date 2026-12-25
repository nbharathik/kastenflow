// The editor's part of a drawing of changes: it holds the decorations and
// moves them along as the page is written in. It is in every editor and does
// nothing until something is drawn; reading and comparing two versions
// (draw.ts) loads only then.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type Transaction } from "@milkdown/kit/prose/state";
import { Mapping } from "@milkdown/kit/prose/transform";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { LOAD_META } from "../pages/editor/sections/key";

/** What every decoration of a drawing says about itself. */
export interface DrawnSpec {
  /** The change it belongs to. */
  change?: string;
  /** Its whole block, which shows when the change is the current one. */
  block?: boolean;
}

interface DrawState {
  set: DecorationSet;
  /** The changes that are drawn, with the current one marked: what the editor shows. */
  shown: DecorationSet;
  /** The current change. */
  id: string | null;
  /** The page as the drawing began and how it has changed since, for what is drawn a little later; null once all is there. */
  later: { doc: Node; since: Mapping } | null;
}

export type DrawMeta =
  /** A new drawing, or none; `more` when some of it follows. */
  | { start: Decoration[]; id: string | null; more: boolean }
  /** What follows, at places in the page as it was when the drawing began. */
  | { add: Decoration[]; more: boolean }
  | { id: string | null };

const EMPTY: DrawState = { set: DecorationSet.empty, shown: DecorationSet.empty, id: null, later: null };

export const drawKey = new PluginKey<DrawState>("KASTEN_CHANGES");

/** The drawing with the bar of the current change. */
function withCurrent(value: DrawState, doc: Node): DrawState {
  if (value.id === null) return { ...value, shown: value.set };
  const blocks = value.set.find(undefined, undefined, (spec: DrawnSpec) => spec.change === value.id && spec.block === true);
  return { ...value, shown: value.set.add(doc, blocks.map(({ from, to }) => Decoration.node(from, to, { class: "is-current-change" }))) };
}

function next(value: DrawState, tr: Transaction): DrawState {
  const meta = tr.getMeta(drawKey) as DrawMeta | undefined;
  const { doc } = tr;
  if (meta && "start" in meta) {
    if (meta.start.length === 0 && !meta.more) return EMPTY;
    return withCurrent({ ...EMPTY, set: DecorationSet.create(doc, meta.start), id: meta.id, later: meta.more ? { doc, since: new Mapping() } : null }, doc);
  }
  if (value === EMPTY) return value;
  // Another text altogether: what was drawn is about the one before.
  if (tr.getMeta(LOAD_META)) return EMPTY;
  let now = value;
  if (tr.docChanged) {
    const later = now.later && { ...now.later, since: new Mapping([...now.later.since.maps, ...tr.mapping.maps]) };
    now = { ...now, set: now.set.map(tr.mapping, doc), shown: now.shown.map(tr.mapping, doc), later };
  }
  if (!meta) return now;
  if ("id" in meta) return withCurrent({ ...now, id: meta.id }, doc);
  if (!now.later) return now;
  const added = now.later.since.maps.length === 0 ? meta.add : DecorationSet.create(now.later.doc, meta.add).map(now.later.since, doc).find();
  return withCurrent({ ...now, set: now.set.add(doc, added), later: meta.more ? now.later : null }, doc);
}

export const changeDrawing = $prose(
  () =>
    new Plugin<DrawState>({
      key: drawKey,
      state: { init: () => EMPTY, apply: (tr, value) => next(value, tr) },
      props: { decorations: (state) => drawKey.getState(state)?.shown },
    }),
);
