// Where notes dragged over the sidebar would land, for the row under the
// pointer and how far down it that is: inside a page or project (its middle),
// or beside it (its edges), in the order the person set: among the pages of
// the page that it is in, or at the top of the section. Pages and projects are
// treated alike. Pure: drag.ts shows and does it.

import { droppedOn } from "../../features/workspace/project-actions";
import { isArchived, keyOfPath, placeFor } from "../../features/workspace/project-order";
import { noteAt } from "../../features/workspace/tree";
import type { NoteMeta } from "../../lib/vault/types";
import { dropPlan, edgeAt } from "../drop-plan";
import type { SideRow, SideSection } from "./rows";

export type Landing =
  /** Into the page of a row. */
  | { kind: "into"; row: string; path: string }
  /** Into a project, or out to the top of Pages (null), shown on the row or the section's header `on`; `unnest` also takes a sub-page that is there already out of its page. */
  | { kind: "move"; on: string; project: string | null; unnest: boolean }
  /** Between two rows in a page: a line above or below `row`. With `holder` it goes into that page first. */
  | { kind: "beside"; row: string; after: boolean; target: string; holder: string | null }
  /** At the top, with `to` of `others`, the keys of the rows beside it, above it; out of the page it is in, if any. */
  | { kind: "top"; row: string; after: boolean; others: readonly string[]; to: number }
  | { kind: "refuse"; why: string };

/** The pages and projects at the top of a section that can be put in order, top to bottom. */
export const listedAtTop = (section: SideSection): SideRow[] =>
  section.id === "Pages" || section.id === "Studios" ? section.rows.filter((row) => row.kind === "note" && row.depth === 0 && !row.quiet) : [];

/** Their keys in the person's order (project-order.ts). */
export const keysAtTop = (section: SideSection): string[] => listedAtTop(section).map((row) => keyOfPath(row.path!));

/** What `row` is or stands under, innermost first. */
function wayUp(section: SideSection, row: SideRow): SideRow[] {
  const byId = new Map(section.rows.map((r) => [r.id, r]));
  const out: SideRow[] = [];
  for (let at: SideRow | undefined = row; at; at = at.parent === null ? undefined : byId.get(at.parent)) out.push(at);
  return out;
}

/** Whether a row is the one of a page or project, which takes others in. */
const takesIn = (row: SideRow): boolean => row.kind === "note" && (row.note?.kind === "page" || row.note?.kind === "project");

/** Above the row `over` at the top, or below it with all that is open in it, and never out of its group (pinned, or the rest). */
function atTop(section: SideSection, over: SideRow, after: boolean, path: string, pinned: readonly string[]): Landing | null {
  const listed = listedAtTop(section);
  const beside = listed.filter((row) => row.path !== path);
  const others = beside.map((row) => keyOfPath(row.path!));
  const at = beside.findIndex((row) => row.id === over.id);
  if (at < 0) return null;
  const to = placeFor(others, pinned, keyOfPath(path), after ? at + 1 : at);
  if (to === listed.findIndex((row) => row.path === path)) return null;
  // The line: above the row it goes before, else under the last one and what is open in it.
  const next = beside[to];
  if (next) return { kind: "top", row: next.id, after: false, others, to };
  const last = beside.at(-1)!;
  return { kind: "top", row: section.rows.findLast((row) => wayUp(section, row).includes(last))!.id, after: true, others, to };
}

/** Into the project of `row`, if any of them goes there. Null paths come from another window and are known only on the drop. */
function intoProject(notes: readonly NoteMeta[], row: SideRow, paths: readonly string[] | null, unnest: boolean): Landing | null {
  const project = row.note!.project!;
  const goes = paths === null || droppedOn(notes, paths, project).some((d) => unnest || d.how !== "out");
  return goes ? { kind: "move", on: row.id, project, unnest } : null;
}

/** What letting go of `paths` would do. `row` is null over a section's header or the empty space under its rows; `pinned` are the keys of what is pinned. */
export function landing(notes: readonly NoteMeta[], section: SideSection, row: SideRow | null, fraction: number, paths: readonly string[] | null, pinned: readonly string[]): Landing | null {
  const one = paths?.length === 1 ? noteAt(notes, paths[0]!) : undefined;
  // It stands apart, wherever it is.
  if (one?.kind === "project" && isArchived(one)) return null;
  const up = row ? wayUp(section, row) : [];
  // A Studio is only put in order, among the Studios.
  if (one && section.id === "Studios" && listedAtTop(section).some((r) => r.path === one.path)) {
    return row ? atTop(section, up.at(-1)!, up.length > 1 || fraction >= 0.5, one.path, pinned) : null;
  }
  const edge = edgeAt(fraction);
  const top = row !== null && row.depth === 0;
  if (top && edge && section.id === "Pages" && takesIn(row) && (one?.kind === "page" || one?.kind === "project")) return atTop(section, row, edge === "after", one.path, pinned);

  const holder = up.find(takesIn);
  if (row && holder === row) {
    // At the top there is no page whose order an edge could mean, and Favourites and Recent only lead to a page.
    const plan = dropPlan(notes, paths, row.note!, top ? 0.5 : fraction);
    if (plan?.kind === "refuse") return plan;
    if (plan?.kind === "beside") return { kind: "beside", row: row.id, after: plan.after, target: row.note!.path, holder: null };
    if (plan?.kind === "out") return { kind: "beside", row: row.id, after: plan.edge === "after", target: row.note!.path, holder: plan.parent };
    if (plan?.kind !== "into") return null;
    return row.note!.kind === "project" ? intoProject(notes, row, paths, true) : { kind: "into", row: row.id, path: row.note!.path };
  }
  // On what a page or project lists besides pages.
  if (holder?.note!.kind === "project") return intoProject(notes, holder, paths, false);
  if (holder) return dropPlan(notes, paths, holder.note!, 0.5)?.kind === "into" ? { kind: "into", row: holder.id, path: holder.note!.path } : null;
  if (section.id !== "Pages") return null;
  return paths === null || droppedOn(notes, paths, null).length > 0 ? { kind: "move", on: section.head, project: null, unnest: true } : null;
}
