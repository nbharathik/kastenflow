// The board's sections as a list to go through: in the order they are read
// (the order they are presented in), each under the section it is in, with
// the things that are in no section counted at the end.

import type { BoardNode } from "../../../../lib/vault/types";
import { contents, hiddenIds, insideCount } from "./sections";
import { slides } from "./slides";

export interface OutlineRow {
  id: string;
  label: string;
  /** How many sections it is inside. */
  depth: number;
  /** How many things are in it. */
  count: number;
  color?: string;
}

export interface BoardOutline {
  rows: OutlineRow[];
  /** The things in no section. */
  loose: number;
}

export function sectionsOf(nodes: readonly BoardNode[]): BoardOutline {
  const sections = slides(nodes);
  const depth = new Map<string, number>();
  const inside = new Set<string>();
  for (const section of sections) {
    for (const node of contents(nodes, section)) {
      if (node.kind === "group") depth.set(node.id, (depth.get(node.id) ?? 0) + 1);
      else inside.add(node.id);
    }
  }
  const hidden = hiddenIds(nodes);
  return {
    rows: sections.map((s) => ({ id: s.id, label: s.label?.trim() || "Section", depth: depth.get(s.id) ?? 0, count: insideCount(nodes, s), color: s.color })),
    loose: nodes.filter((n) => n.kind !== "group" && !inside.has(n.id) && !hidden.has(n.id)).length,
  };
}
