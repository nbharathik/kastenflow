// Which properties a view shows, and how its cards look: the settings the
// "Properties" menu and the card settings write, for every kind of view.
//
// A view keeps the keys it shows in `columns`, in order. One saved before that
// was so for lists, galleries and boards has none, and goes on showing what it
// showed: a table and a board every property, a list and a gallery the first
// three and the calculated ones. A new view says what it shows from the start:
// a list and a gallery nothing, a table and a board a few.

import type { PropDef, TagSchema, TagView, TagViewKind } from "../../../lib/vault/types";
import { isFormula } from "../formula/rows";
import { BUILT_IN, groupDef, ROW_FIELDS, ROW_LABELS, spans } from "../model";

/** A property a view can show: one the schema describes, or a field every note has. */
export interface ShownDef {
  key: string;
  label: string;
  /** Its definition; null for a field every note has. */
  def: PropDef | null;
}

/** The fields every note has that a view can show. */
const FIELDS = ["created", "updated", "modified"] as const;
const FEW = 4;

/** Everything a view could show, the schema's properties first. */
export function offered(view: TagView, schema: TagSchema | null): ShownDef[] {
  const props = (schema?.properties ?? []).filter((p) => p.key !== "title").map((def) => ({ key: def.key, label: def.key, def }));
  const own = new Set(props.map((p) => p.key));
  const fields: readonly string[] = spans(view) ? [...FIELDS, ...ROW_FIELDS] : FIELDS;
  return [...props, ...fields.filter((key) => !own.has(key)).map((key) => ({ key, label: BUILT_IN[key] ?? ROW_LABELS[key] ?? key, def: null }))];
}

/** What a view that never said shows. */
function unsaid(view: TagView, schema: TagSchema | null): string[] {
  const props = (schema?.properties ?? []).filter((p) => p.key !== "title");
  if (view.type === "list" || view.type === "gallery") return props.filter((def, i) => i < 3 || isFormula(def)).map((p) => p.key);
  if (view.type === "kanban") {
    const by = groupDef(view, schema)?.key;
    return props.filter((p) => p.key !== by).map((p) => p.key);
  }
  return props.map((p) => p.key);
}

/** The keys a view shows, in order, known or not. */
export const shownKeys = (view: TagView, schema: TagSchema | null): string[] =>
  Array.isArray(view.columns) ? [...new Set(view.columns.filter((key): key is string => typeof key === "string" && key !== "title"))] : unsaid(view, schema);

/** The properties a view shows, in order. */
export function shownDefs(view: TagView, schema: TagSchema | null): ShownDef[] {
  const known = new Map(offered(view, schema).map((d) => [d.key, d]));
  return shownKeys(view, schema).flatMap((key) => known.get(key) ?? []);
}

/** The view with one property shown (at the end) or hidden. Keys nobody describes any more stay where they were. */
export function withShown(view: TagView, schema: TagSchema | null, key: string, on: boolean): TagView {
  const keys = shownKeys(view, schema);
  if (keys.includes(key) === on) return view;
  return { ...view, columns: on ? [...keys, key] : keys.filter((k) => k !== key) };
}

/** The view with `key` moved to stand before `before` (null: at the end). */
export function withShownOrder(view: TagView, schema: TagSchema | null, key: string, before: string | null): TagView {
  const keys = shownKeys(view, schema);
  if (!keys.includes(key) || key === before) return view;
  const rest = keys.filter((k) => k !== key);
  const at = before === null ? rest.length : rest.indexOf(before);
  const next = [...rest.slice(0, at < 0 ? rest.length : at), key, ...(at < 0 ? [] : rest.slice(at))];
  return next.every((k, i) => k === keys[i]) ? view : { ...view, columns: next };
}

/** What a new view of `kind` shows to begin with. */
export function firstColumns(kind: TagViewKind, schema: TagSchema | null, groupBy?: string): string[] | undefined {
  const props = (schema?.properties ?? []).filter((p) => p.key !== "title");
  if (kind === "list" || kind === "gallery") return [];
  if (kind === "table") return props.length > FEW ? props.slice(0, FEW).map((p) => p.key) : undefined;
  if (kind === "kanban") return props.filter((p) => p.key !== groupBy && (p.type === "date" || p.type === "select")).slice(0, 2).map((p) => p.key);
  return undefined;
}

export type CardPreview = "cover" | "text" | "none";
export type CardSize = "small" | "medium" | "large";

/** What a gallery's card has above its title: the page's cover (the default), its first lines, or nothing. */
export const cardPreview = (view: TagView): CardPreview => (view.card_preview === "text" || view.card_preview === "none" ? view.card_preview : "cover");
export const cardSize = (view: TagView): CardSize => (view.card_size === "small" || view.card_size === "large" ? view.card_size : "medium");

/** The view with a card setting changed; one at its default is left out of the file. */
export function withCard(view: TagView, change: { preview?: CardPreview; size?: CardSize }): TagView {
  const next = { ...view };
  if (change.preview) next.card_preview = change.preview;
  if (change.size) next.card_size = change.size;
  if (next.card_preview === "cover") delete next.card_preview;
  if (next.card_size === "medium") delete next.card_size;
  return next;
}
