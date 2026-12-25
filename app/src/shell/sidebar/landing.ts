// Where pages dragged over the sidebar would land, for the row under the
// pointer and how far down it that is: inside a page (its middle), beside one
// that is inside a page (its edges, in the order the person set), or in the
// project or the Pages around it, which are kept in the order of the titles.
// A dragged project goes between two others. Pure: drag.ts shows and does it.

import { projectKey, groupOf, slotOf, targetOf } from "../../features/workspace/project-order";
import { droppedOn } from "../../features/workspace/project-actions";
import type { NoteMeta } from "../../lib/vault/types";
import { dropPlan } from "../drop-plan";
import type { SideRow, SideSection } from "./rows";

export type Landing =
  /** Into the page or project of a row. */
  | { kind: "into"; row: string; path: string }
  /** Into a project or Pages (null), shown on the row or the section's header `on`; `unnest` also takes a sub-page that is there already out of its page. */
  | { kind: "move"; on: string; project: string | null; unnest: boolean }
  /** Between two rows: a line above or below `row`. With `holder` it goes into that page first. */
  | { kind: "beside"; row: string; after: boolean; target: string; holder: string | null }
  /** A project's new place among the projects listed. */
  | { kind: "project"; row: string; after: boolean; from: number; to: number; shown: readonly string[] }
  | { kind: "refuse"; why: string };

/** The projects a section lists that can be put in order, top to bottom. */
export const listedProjects = (section: SideSection): SideRow[] => section.rows.filter((row) => row.kind === "note" && row.depth === 0 && !row.quiet && row.note?.kind === "project");

/** The row at the top of its section that `row` stands under, or itself. */
export function topOf(section: SideSection, row: SideRow): SideRow {
  const byId = new Map(section.rows.map((r) => [r.id, r]));
  let at = row;
  while (at.parent !== null) at = byId.get(at.parent) ?? { ...at, parent: null };
  return at;
}

/** Whether dropping `paths` on `project` would move any of them. Null paths come from another window and are known only on the drop. */
const moves = (notes: readonly NoteMeta[], paths: readonly string[] | null, project: string | null, unnest: boolean): boolean =>
  paths === null || droppedOn(notes, paths, project).some((d) => unnest || !d.unnest);

/** For pages: `row` is null over a section's header or the empty space under its rows. */
export function landPages(notes: readonly NoteMeta[], section: SideSection, row: SideRow | null, fraction: number, paths: readonly string[] | null): Landing | null {
  // On its edge a row at the top is not what is meant, but the list around it.
  let around = row === null;
  if (row?.kind === "note" && row.note?.kind === "page") {
    const plan = dropPlan(notes, paths, row.note, fraction);
    if (plan?.kind === "into") return { kind: "into", row: row.id, path: row.note.path };
    if (plan?.kind === "refuse") return plan;
    if (plan?.kind === "beside") return { kind: "beside", row: row.id, after: plan.after, target: row.note.path, holder: null };
    if (plan?.kind === "out" && plan.parent !== null) return { kind: "beside", row: row.id, after: plan.edge === "after", target: row.note.path, holder: plan.parent };
    around = plan?.kind === "out";
  }
  if (section.id === "Pages") return moves(notes, paths, null, around) ? { kind: "move", on: section.head, project: null, unnest: around } : null;
  if (row === null || (section.id !== "Projects" && section.id !== "Studios")) return null;
  const project = projectRow(section, row);
  const folder = project?.note?.project;
  if (!project || !folder) return null;
  const unnest = around || project === row;
  return moves(notes, paths, folder, unnest) ? { kind: "move", on: project.id, project: folder, unnest } : null;
}

/** The project's row that `row` is or stands under. */
function projectRow(section: SideSection, row: SideRow): SideRow | null {
  const byId = new Map(section.rows.map((r) => [r.id, r]));
  for (let at: SideRow | undefined = row; at; at = at.parent === null ? undefined : byId.get(at.parent)) if (at.note?.kind === "project" && at.kind === "note") return at;
  return null;
}

/** For a project (its key), over a row of the section it stands in: above the one under the pointer in its top half, else below it with its open rows, and never out of its group (pinned, or the rest). */
export function landProject(section: SideSection, key: string, row: SideRow, fraction: number, pinned: readonly string[]): Landing | null {
  const listed = listedProjects(section);
  const shown = listed.map((r) => projectKey(r.note!));
  const from = shown.indexOf(key);
  const top = topOf(section, row);
  const over = listed.findIndex((r) => r.id === top.id);
  if (from < 0 || over < 0) return null;
  const slot = top.id === row.id && fraction < 0.5 ? over : over + 1;
  const { start, end } = groupOf(shown, pinned, from);
  const to = Math.min(Math.max(targetOf(from, slot), start), end);
  if (to === from) return null;
  const at = slotOf(from, to);
  // The line: above the row it goes before, else under the last one (and what is open in it).
  if (at < listed.length) return { kind: "project", row: listed[at]!.id, after: false, from, to, shown };
  const inside = section.rows.filter((r) => topOf(section, r).id === listed.at(-1)!.id);
  return { kind: "project", row: inside.at(-1)!.id, after: true, from, to, shown };
}
