// Where in a view pages dragged in from elsewhere would land: the group or the
// column under the pointer, whose value they take, and the row they stand
// before or after while the view has no sort. Read from what is drawn, so that
// every view answers alike.

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { groupDef } from "./model";
import { columnKey } from "./views/kanban/model";
import { headOf, listSpec, valueToMove } from "./views/list/groups";
import { groupId, groupLabel, type GroupSpec } from "./views/table/group";

export interface DropSpot {
  /** What is marked, and how (`data-drop`). */
  el: HTMLElement;
  how: "into" | "before" | "after";
  /** The page they go before or after; null where the view keeps no order, or no page is there. */
  over: string | null;
  after: boolean;
  /** The group they join, and how it is called. */
  group: { spec: GroupSpec; id: string | null; label: string } | null;
}

export interface DropView {
  view: TagView;
  schema: TagSchema | null;
  /** The view keeps an order by hand. */
  ordered: boolean;
  noteAt(path: string): NoteMeta | undefined;
  /** A relation's id as the title of its page. */
  titleOf?(id: string): string;
}

const TITLED = "[data-row], .kasten-table-row[data-opens]";
const pathOf = (el: HTMLElement | null): string | null => el?.dataset.row ?? el?.dataset.opens ?? null;

/** What dropping pages at the point (x, y) over `target` does in this view; null where one place is as good as another. */
export function spotAt(target: Element, x: number, y: number, { view, schema, ordered, noteAt, titleOf }: DropView): DropSpot | null {
  const row = target.closest<HTMLElement>(TITLED);
  const found = pathOf(row);
  const on = row && found && noteAt(found) ? { el: row, path: found } : null;
  const grouped = groupUnder(target, on?.path ?? null, view, schema, noteAt, titleOf);
  if (grouped === undefined) return null;
  // A board keeps an order in its columns; the other views only without groups.
  if (on && ordered && (view.type === "kanban" || !grouped) && !(view.type === "table" && view.sub_items === true)) {
    const box = on.el.getBoundingClientRect();
    const after = view.type === "gallery" ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
    return { el: on.el, how: after ? "after" : "before", over: on.path, after, group: grouped?.group ?? null };
  }
  return grouped && { el: grouped.el, how: "into", over: null, after: false, group: grouped.group };
}

/** The group under the pointer; null where the view has none, undefined where pages cannot be put in it. */
function groupUnder(target: Element, path: string | null, view: TagView, schema: TagSchema | null, noteAt: DropView["noteAt"], titleOf: DropView["titleOf"]): { el: HTMLElement; group: NonNullable<DropSpot["group"]> } | null | undefined {
  if (view.type === "kanban") {
    const el = target.closest<HTMLElement>("[data-column]");
    const def = groupDef(view, schema);
    if (!el || !def || el.dataset.refuses !== undefined) return undefined;
    const id = def.options.find((option) => columnKey(option) === el.dataset.column) ?? null;
    const spec: GroupSpec = { key: def.key, kind: "select", options: def.options };
    return { el, group: { spec, id, label: groupLabel(spec, id) } };
  }
  if (view.type !== "table" && view.type !== "list" && view.type !== "gallery") return undefined;
  const spec = listSpec(view, schema);
  if (!spec) return null;
  const el = target.closest<HTMLElement>(view.type === "table" ? ".kasten-table-row" : ".ui-group");
  if (!el) return undefined;
  const note = path === null ? undefined : noteAt(path);
  const head = view.type === "table" ? el.dataset.flip : el.querySelector<HTMLElement>("[data-row]")?.dataset.row;
  if (!note && !head?.startsWith("group")) return undefined;
  const id = note ? groupId(note, spec) : head === headOf(null) || head === "group:null" ? null : head!.slice("group:".length);
  if (!schema?.properties.some((p) => p.key === spec.key)) return undefined;
  return { el, group: { spec, id, label: groupLabel(spec, id, titleOf) } };
}

/** What each of the pages has to be given to be in the group; those in it already are left out. */
export function valuesFor(notes: readonly NoteMeta[], group: DropSpot["group"], schema: TagSchema | null): { note: NoteMeta; props: Record<string, unknown> }[] {
  if (!group) return [];
  const { spec, id } = group;
  return notes.flatMap((note) => {
    if (groupId(note, spec) === id && (id !== null || note.props[spec.key] === undefined)) return [];
    const value = valueToMove(note, spec, id, schema);
    return value === undefined ? [] : [{ note, props: { [spec.key]: value } }];
  });
}
