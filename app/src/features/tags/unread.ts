// What a saved view says that this version cannot use: a condition or a
// setting of a newer one, or one written by hand in another shape. A view is
// shown without it, carries it along unseen, and is saved with it again.

import type { TagView } from "../../lib/vault/types";

const UNREAD = Symbol("what the view says besides");

const LISTS = ["filter", "sort", "columns"] as const;
type List = (typeof LISTS)[number];

interface Unread {
  /** Items of its lists, each with its place. */
  items: Partial<Record<List, (readonly [at: number, item: unknown])[]>>;
  settings: Record<string, unknown>;
}

type Carrying = Record<string, unknown> & { [UNREAD]?: Unread };

/** `view`, read from `raw`, carrying what was left out of it. `items` are those of its lists that were. */
export function carrying(view: TagView, raw: Readonly<Record<string, unknown>>, items: Unread["items"]): TagView {
  const settings = Object.fromEntries(Object.entries(raw).filter(([key, value]) => value !== null && (!(key in view) || ((LISTS as readonly string[]).includes(key) && !Array.isArray(value)))));
  if (Object.keys(settings).length > 0 || Object.values(items).some((list) => list.length > 0)) (view as Carrying)[UNREAD] = { items, settings };
  return view;
}

/** The view as it is saved: with what it carries, but for a setting that was chosen anew. */
export function whole(view: TagView): TagView {
  const { [UNREAD]: unread, ...rest } = view as Carrying;
  if (!unread) return view;
  const out: Record<string, unknown> = rest;
  for (const key of LISTS) {
    const items = unread.items[key];
    if (!items?.length) continue;
    const list = Array.isArray(out[key]) ? [...(out[key] as unknown[])] : [];
    for (const [at, item] of items) list.splice(at, 0, item);
    out[key] = list;
  }
  for (const [key, value] of Object.entries(unread.settings)) {
    const now = out[key];
    if (now === undefined || (Array.isArray(now) && now.length === 0)) out[key] = value;
  }
  return out as TagView;
}
