import { describe, expect, it } from "vitest";

import type { BoardNode } from "../../../../lib/vault/types";
import { sectionsOf } from "./board-outline";

const at = (id: string, kind: "group" | "text", x: number, y: number, width: number, height: number, rest: Partial<BoardNode> = {}): BoardNode => ({ id, kind, x, y, width, height, ...rest });

describe("a board's sections as a list", () => {
  it("reads them in rows, a section's own under it, and counts what is in each and in none", () => {
    const { rows, loose } = sectionsOf([
      at("right", "group", 1000, 0, 500, 500, { label: "Later" }),
      at("left", "group", 0, 0, 800, 600, { label: "Now" }),
      at("in", "group", 40, 200, 400, 300, { color: "4" }),
      at("a", "text", 60, 260, 100, 60),
      at("b", "text", 500, 60, 100, 60),
      at("c", "text", 0, 900, 100, 60),
    ]);
    expect(rows).toEqual([
      { id: "left", label: "Now", depth: 0, count: 3, color: undefined },
      { id: "in", label: "Section", depth: 1, count: 1, color: "4" },
      { id: "right", label: "Later", depth: 0, count: 0, color: undefined },
    ]);
    expect(loose).toBe(1);
  });
});
