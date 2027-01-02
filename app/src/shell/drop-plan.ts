// What dropping pages on the row of a page or project in the sidebar does, by
// where on the row they land: the middle puts them inside it, the top or
// bottom edge puts them before or after it: reordering among the pages of the
// same page or project, otherwise into the one the row is in. Beside a row
// that is in none they stand at the top, which landing.ts sees to.

import type { NoteMeta } from "../lib/vault/types";
import { nestable } from "../features/workspace/placing";
import { droppedOn } from "../features/workspace/project-actions";
import { siblingsOf } from "../features/workspace/reorder";
import { holderOf, isWithin, noteAt } from "../features/workspace/tree";
import { movedIds } from "../features/workspace/tree-order";

export type Edge = "before" | "after";

export type DropPlan =
  | { kind: "into"; edge?: undefined }
  | { kind: "beside"; moved: string; target: string; after: boolean; edge: Edge }
  | { kind: "out"; path: string; parent: string; edge: Edge }
  | { kind: "refuse"; why: string; edge?: undefined };

/** The share of a row, top and bottom, that counts as its edge. */
const EDGE = 0.25;

/** The edge of a row that is meant `fraction` of the way down it; null in its middle. */
export const edgeAt = (fraction: number): Edge | null => (fraction < EDGE ? "before" : fraction > 1 - EDGE ? "after" : null);

const CYCLE = "A page cannot go inside itself or its own sub-page.";

/** What a drop of `paths` (null: from another window, known only on drop) on
 * the row of `into`, `fraction` of the way down it, would do; null for none. */
export function dropPlan(notes: readonly NoteMeta[], paths: readonly string[] | null, into: NoteMeta, fraction: number): DropPlan | null {
  if (into.kind !== "page" && into.kind !== "project") return null;
  const dragged = paths?.map((p) => noteAt(notes, p)).filter((n): n is NoteMeta => n !== undefined);
  const edge = edgeAt(fraction);

  if (!dragged) return edge ? null : { kind: "into" };
  // Passing over the row being dragged is not a drop on it.
  if (dragged.some((n) => n.path === into.path)) return null;
  const cyclic = dragged.some((n) => isWithin(notes, into.path, n));
  if (!edge || dragged.length !== 1) {
    // Into a project goes what does not lie in its folder yet as well.
    const going = into.kind === "project" ? droppedOn(notes, paths!, into.project) : nestable(notes, paths!, into);
    return going.length > 0 ? { kind: "into" } : cyclic ? { kind: "refuse", why: CYCLE } : null;
  }

  const moved = dragged[0]!;
  const beside = siblingsOf(notes, into);
  if (!beside) return null;
  if (cyclic || isWithin(notes, beside.holder.path, moved)) return { kind: "refuse", why: CYCLE };
  if (holderOf(notes, moved)?.path === beside.holder.path) {
    const ids = moved.id && into.id ? movedIds(beside.list, moved.id, into.id, edge === "after") : null;
    return ids ? { kind: "beside", moved: moved.id!, target: into.id!, after: edge === "after", edge } : null;
  }
  return nestable(notes, [moved.path], beside.holder).length > 0 ? { kind: "out", path: moved.path, parent: beside.holder.path, edge } : null;
}
