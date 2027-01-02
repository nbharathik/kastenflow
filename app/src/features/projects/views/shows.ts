// What a project's view is about: its tasks (pages tagged `task`, with that
// tag's properties) or its pages and cards (with the properties the project's
// own page names). And what is added when a view needs a property it lacks.
// Pure functions, unit tested.

import { isDoneIn } from "../../../lib/done";
import type { NoteMeta, PropDef, TagSchema, TagView } from "../../../lib/vault/types";
import { BUILT_IN, groupDef, ROW_LABELS, notesWith, scoped } from "../../tags/model";
import { ofView, type ViewOf } from "../overview/overview";

export const TASK_TAG = "task";

/** What a board and a timeline need, as they are added. */
export const STATUS: PropDef = { key: "status", type: "select", options: ["Todo", "Doing", "Done"] };
export const START: PropDef = { key: "start", type: "date", options: [] };
export const DUE: PropDef = { key: "due", type: "date", options: [] };

/** The properties of a project's pages, in the shape a tag's have. It is no tag: nothing is ever saved under it. */
export const pagesSchema = (folder: string, properties: readonly PropDef[] | undefined): TagSchema => ({ name: folder, color: null, properties: [...(properties ?? [])], views: [], path: "" });

/** The notes a view covers, before its filters. */
export function coveredBy(notes: readonly NoteMeta[], view: TagView, folder: string): NoteMeta[] {
  const mine = scoped(notes, { ...view, scope: view.scope ?? "project" }, folder);
  return ofView(view) === "tasks" ? notesWith(mine, TASK_TAG) : mine;
}

/** The columns of a board of tasks that the to-do lines of the project's pages stand in, the open and the done ones; null where
 * nothing says what is finished: a board by priority has no place for a to-do line. */
export function lineColumns(view: TagView, schema: TagSchema | null): { open: string; done: string } | null {
  const options = view.type === "kanban" && ofView(view) === "tasks" ? (groupDef(view, schema)?.options ?? []) : [];
  const done = options.find((o) => isDoneIn({ status: o }));
  const open = options.find((o) => /^(to ?do|open|next|backlog)$/i.test(o.trim())) ?? options.find((o) => o !== done);
  return done === undefined || open === undefined ? null : { open, done };
}

const has = (properties: readonly PropDef[], type: string) => properties.some((p) => p.type === type);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The properties a view needs and does not have yet; none when it can be drawn. */
export function missingFor(view: TagView, properties: readonly PropDef[]): PropDef[] {
  // Tasks are charted by their status; pages can always be charted by when they were made.
  if (view.type === "kanban" || (view.type === "chart" && view.group_by === STATUS.key)) return has(properties, "select") ? [] : [STATUS];
  if (view.type === "timeline") return has(properties, "date") ? [] : [START, DUE];
  // A calendar of pages shows every day they hold, whichever property says it.
  if (view.type === "calendar") return ofView(view) === "pages" || has(properties, "date") ? [] : [DUE];
  return [];
}

/** The start and the end a timeline takes when nobody chose: Start and Due where there are such. */
export function withDates(view: TagView, properties: readonly PropDef[]): TagView {
  if (view.type !== "timeline" || view.start || view.end) return view;
  const dates = properties.filter((p) => p.type === "date");
  const start = dates.find((p) => same(p.key, START.key)) ?? dates[0];
  const end = dates.find((p) => p !== start && same(p.key, DUE.key)) ?? dates.find((p) => p !== start);
  return start ? { ...view, start: start.key, ...(end ? { end: end.key } : {}) } : view;
}

/** `have` with `more`, but for those it has under that name in any case. */
export const joined = (have: readonly PropDef[], more: readonly PropDef[]): PropDef[] => [...have, ...more.filter((m) => !have.some((h) => same(h.key, m.key)))];

/** The view showing the other thing. What it said of properties the other does not have goes. */
export function showing(view: TagView, of: ViewOf): TagView {
  if (ofView(view) === of) return view;
  const { group_by: _g, start: _s, end: _e, date: _d, color_by: _c, value: _v, measure: _m, columns: _cols, ...rest } = view;
  const kept = ({ key }: { key: string }) => key in BUILT_IN || key in ROW_LABELS;
  return { ...rest, of, ...(view.type === "chart" ? { group_by: of === "tasks" ? STATUS.key : "created" } : {}), ...(view.filter ? { filter: view.filter.filter(kept) } : {}), ...(view.sort ? { sort: view.sort.filter(kept) } : {}) };
}
