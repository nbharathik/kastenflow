// A view made into another kind: it keeps its name, filters, sorts and
// everything else it has, and gets what the new kind cannot do without. Going
// back finds the settings of before. Pure.

import type { TagSchema, TagView, TagViewKind } from "../../../lib/vault/types";
import { KIND_NAMES, newView } from "../model";
import { laneDef } from "../views/timeline/items";
import { groupChoices } from "../views/table/group";

const lower = (s: string) => s.toLowerCase();

export function asKind(view: TagView, kind: TagViewKind, schema: TagSchema | null, views: readonly TagView[]): TagView {
  if (view.type === kind) return view;
  const others = views.filter((v) => v.name !== view.name);
  const fresh = newView(kind, schema, others);
  const next: TagView = { ...view, type: kind };
  // "Table", or "Table 2", was named after its kind: it goes on being so.
  if (new RegExp(`^${KIND_NAMES[view.type]}( \\d+)?$`, "i").test(view.name)) next.name = fresh.name;
  const named = (key: unknown, type: string) => schema?.properties.some((p) => p.key === key && p.type === type) ?? false;
  if (kind === "kanban" && !named(view.group_by, "select")) {
    if (fresh.group_by) next.group_by = fresh.group_by;
    else delete next.group_by;
  }
  if (kind === "calendar" && !named(view.date, "date") && fresh.date) next.date = fresh.date;
  if (kind === "timeline") {
    if (!named(view.start, "date")) {
      if (fresh.start) next.start = fresh.start;
      if (fresh.end) next.end = fresh.end;
      else delete next.end;
    }
    if (!next.scale) next.scale = fresh.scale;
    if (!laneDef(next, schema)) delete next.group_by;
  }
  if (kind === "chart") {
    if (!next.group_by) next.group_by = fresh.group_by;
    const numbers = schema?.properties.some((p) => p.key === view.value && (p.type === "number" || p.type === "formula"));
    if (!numbers) {
      delete next.value;
      delete next.measure;
    }
  }
  if (kind === "table" && view.group_by && !groupChoices(next, schema).some((c) => c.key === view.group_by)) delete next.group_by;
  // A list that showed nothing beside its titles would be a table without columns.
  if ((kind === "table" || kind === "kanban") && view.columns?.length === 0) {
    if (fresh.columns) next.columns = fresh.columns;
    else delete next.columns;
  }
  return next;
}

/** Whether another view has this name already. */
export const taken = (views: readonly TagView[], name: string): boolean => views.some((v) => lower(v.name) === lower(name));
