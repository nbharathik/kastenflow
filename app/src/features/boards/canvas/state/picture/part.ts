// Which part of the board a picture shows: all of it, one section with what
// is in it, or what is picked. What a fold hides is left out, as on screen.

import type { BoardNode } from "../../../../../lib/vault/types";
import type { BoardDoc } from "../../model/apply";
import { area, bounds, holds, rectOf, shownRect, type Rect } from "../../model/geometry";
import { hiddenIds } from "../../model/sections";
import type { Scene } from "./draw";

export type Part = { of: "all" } | { of: "section"; id: string } | { of: "picked"; ids: readonly string[] };

/** The room left around what is drawn. */
const MARGIN = 32;

/** The things of `part`, larger sections first; a section brings what it holds. */
function thingsOf(doc: BoardDoc, part: Part): BoardNode[] {
  const hidden = hiddenIds(doc.nodes);
  const seen = doc.nodes.filter((node) => !hidden.has(node.id));
  const roots = part.of === "all" ? null : new Set(part.of === "section" ? [part.id] : part.ids);
  const sections = seen.filter((node) => node.kind === "group" && !node.collapsed && roots?.has(node.id));
  const kept = roots ? seen.filter((node) => roots.has(node.id) || sections.some((section) => holds(rectOf(section), shownRect(node)))) : seen;
  const groups = kept.filter((node) => node.kind === "group").sort((a, b) => area(rectOf(b)) - area(rectOf(a)));
  return [...groups, ...kept.filter((node) => node.kind !== "group")];
}

const around = (r: Rect): Rect => ({ x: r.x - MARGIN, y: r.y - MARGIN, width: r.width + 2 * MARGIN, height: r.height + 2 * MARGIN });

/** What the picture draws, or null when there is nothing there. Connections come with both of their ends. */
export function sceneOf(doc: BoardDoc, part: Part): Omit<Scene, "shown"> | null {
  const nodes = thingsOf(doc, part);
  const box = bounds(nodes.map(shownRect));
  if (!box) return null;
  const ids = new Set(nodes.map((node) => node.id));
  return { nodes, edges: doc.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)), frame: around(box) };
}
