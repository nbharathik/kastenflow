// What a view in a page shows: the pages its links go to, by the app's own
// rules for links, and its settings as a view of a database has them. Pure.

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { applyView, groupDef, KIND_NAMES, readView } from "../tags/model";
import { firstColumns } from "../tags/views/shown";
import { directoryOf, type Place } from "../workspace/links";
import { PAGES_KINDS, type PagesForm, type PagesItem, type PagesKind } from "./form";
import { sameJson, type Settings } from "./settings";

export interface PagesShown {
  /** The pages, each once, in the links' order. */
  notes: NoteMeta[];
  /** Where in the list the links to each page stand, by its path. */
  places: ReadonlyMap<string, readonly number[]>;
  /** How many links go to no page now: it is in the trash, or gone. */
  missing: number;
  /** How many links could mean several pages. */
  unclear: number;
}

/** The pages the links go to, written in the page at `from`. */
export function pagesOf(items: readonly PagesItem[], notes: readonly NoteMeta[], from: Place): PagesShown {
  const directory = directoryOf(notes);
  const shown: NoteMeta[] = [];
  const places = new Map<string, number[]>();
  let missing = 0;
  let unclear = 0;
  items.forEach((item, i) => {
    const found = directory.resolve(item.target, from);
    if (!found) missing++;
    else if (!("note" in found)) unclear++;
    else {
      const had = places.get(found.note.path);
      if (had) had.push(i);
      else {
        places.set(found.note.path, [i]);
        shown.push(found.note);
      }
    }
  });
  return { notes: shown, places, missing, unclear };
}

/** The new order of a list's `count` links that puts the pages at `paths` in that order. Links it does not name keep their places. */
export function orderOf(paths: readonly string[], places: PagesShown["places"], count: number): number[] {
  const wanted = paths.flatMap((path) => places.get(path)?.[0] ?? []);
  const slots = [...wanted].sort((a, b) => a - b);
  const order = Array.from({ length: count }, (_, i) => i);
  slots.forEach((slot, i) => (order[slot] = wanted[i]!));
  return order;
}

/** A page's view as the views of a database are given: a list and a gallery that say nothing show only titles. */
export function viewFor({ kind, settings }: PagesForm, schema: TagSchema | null): TagView {
  const { properties: _kept, name, ...rest } = settings;
  const view = readView({ ...rest, name: typeof name === "string" && name.trim() ? name : KIND_NAMES[kind], type: kind })!;
  if (view.columns) return view;
  const columns = firstColumns(kind, schema, groupDef(view, schema)?.key);
  return columns ? { ...view, columns } : view;
}

/** What `next` changes of the view shown: the settings to write, and another kind if it has one. */
export function changeOf(view: TagView, next: TagView): { settings: Settings; kind: PagesKind | null } {
  const settings: Settings = {};
  for (const key of new Set([...Object.keys(view), ...Object.keys(next)])) {
    if (key !== "type" && !sameJson(view[key as keyof TagView], next[key as keyof TagView])) settings[key] = next[key as keyof TagView];
  }
  const kind = PAGES_KINDS.find((k) => k === next.type) ?? null;
  return { settings, kind: kind === view.type ? null : kind };
}

/** The pages filtered and sorted by the view; with no sort in the links' order. */
export function shownIn(notes: readonly NoteMeta[], view: TagView, schema: TagSchema | null): NoteMeta[] {
  const passing = applyView(notes, view, schema);
  if ((view.sort?.length ?? 0) > 0) return passing;
  const at = new Map(notes.map((note, i) => [note.path, i]));
  return passing.sort((a, b) => at.get(a.path)! - at.get(b.path)!);
}
