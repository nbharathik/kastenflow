// Lining things up while they are dragged or resized: their edges and centres
// land on those of the things in view, and their gaps match the gaps beside
// them (the geometry is the slides' own). What there is to line up with is
// gathered once per drag, and again only when the view moves. Alt held down
// switches it off. The lines are kept apart from the board's state, so a drag
// redraws only them.

import { snapMove, snapResize, type Guide, type Handle, type Rect } from "@kasten-slides/canvas";
import type { NodeChange } from "@xyflow/react";
import { createStore, type StoreApi } from "zustand/vanilla";

import type { BoardNode } from "../../../../lib/vault/types";
import { overlaps, shownRect, union, type Rect as Box } from "../model/geometry";
import type { FlowNode } from "../model/flow";

/** How near, in pixels on screen, counts as lined up. */
const NEAR = 6;

export type View = Box & { zoom: number };
export type Guides = StoreApi<{ guides: readonly Guide[] }>;
export const createGuides = (): Guides => createStore(() => ({ guides: [] as readonly Guide[] }));

const toRect = (box: Box): Rect => ({ x: box.x, y: box.y, w: box.width, h: box.height });

export interface SnapInput {
  nodes: readonly BoardNode[];
  hidden: ReadonlySet<string>;
  /** What moves, sections' contents included: never lined up with. */
  moving: ReadonlySet<string>;
  /** What was taken hold of. */
  held: readonly string[];
  view: () => View | null;
}

/** One drag or resize that lines up. Made as it starts, ended with `end`. */
export class Snapping {
  private readonly start: Box | null;
  private readonly lead: Map<string, Box>;
  private targets: Rect[] = [];
  private seen = "";
  private off = false;
  /** Where the resized thing is by the pointer, and where it was put. */
  private raw: Box | null = null;
  placed: Box | null = null;

  constructor(
    private readonly input: SnapInput,
    private readonly guides: Guides,
  ) {
    const held = new Set(input.held);
    this.lead = new Map(input.nodes.filter((n) => held.has(n.id)).map((n) => [n.id, shownRect(n)]));
    const boxes = [...this.lead.values()];
    this.start = boxes.length ? boxes.reduce(union) : null;
    if (typeof window !== "undefined") {
      window.addEventListener("pointermove", this.hear, true);
      window.addEventListener("keydown", this.hear, true);
      window.addEventListener("keyup", this.hear, true);
    }
  }

  private readonly hear = (event: PointerEvent | KeyboardEvent) => {
    this.off = event.altKey;
  };

  end(): void {
    window.removeEventListener("pointermove", this.hear, true);
    window.removeEventListener("keydown", this.hear, true);
    window.removeEventListener("keyup", this.hear, true);
    this.show([]);
  }

  private show(guides: readonly Guide[]): void {
    if (guides.length > 0 || this.guides.getState().guides.length > 0) this.guides.setState({ guides });
  }

  /** What is in view and stays where it is, and how near is near at this zoom. */
  private around(): { targets: readonly Rect[]; threshold: number } | null {
    const view = this.input.view();
    if (!view || this.off) return null;
    const key = `${view.x} ${view.y} ${view.zoom}`;
    if (key !== this.seen) {
      this.seen = key;
      this.targets = [];
      for (const node of this.input.nodes) {
        if (this.input.moving.has(node.id) || this.input.hidden.has(node.id)) continue;
        const box = shownRect(node);
        if (overlaps(box, view)) this.targets.push(toRect(box));
      }
    }
    return { targets: this.targets, threshold: NEAR / view.zoom };
  }

  /** The moves React Flow asks for, all shifted by the same bit when that lines them up. */
  drag(changes: NodeChange<FlowNode>[]): NodeChange<FlowNode>[] {
    const first = changes.find((c) => c.type === "position" && c.position && this.lead.has(c.id));
    if (!first || first.type !== "position" || !first.position || !this.start) return changes;
    const from = this.lead.get(first.id)!;
    const now = { ...this.start, x: this.start.x + first.position.x - from.x, y: this.start.y + first.position.y - from.y };
    const around = this.around();
    const { dx, dy, guides } = around ? snapMove(toRect(now), around.targets, null, { threshold: around.threshold }) : NONE;
    this.show(guides);
    if (dx === 0 && dy === 0) return changes;
    return changes.map((c) => (c.type === "position" && c.position ? { ...c, position: { x: c.position.x + dx, y: c.position.y + dy } } : c));
  }

  /** The same for a resize: only the edges being dragged line up. */
  resize(changes: NodeChange<FlowNode>[]): NodeChange<FlowNode>[] {
    const id = this.input.held[0]!;
    const raw = { ...(this.raw ?? this.start!) };
    let ours = false;
    for (const c of changes) {
      if (c.type === "position" && c.id === id && c.position) Object.assign(raw, c.position);
      else if (c.type === "dimensions" && c.id === id && c.dimensions && c.resizing !== undefined) Object.assign(raw, c.dimensions);
      else continue;
      ours = true;
    }
    if (!ours || !this.start) return changes;
    this.raw = raw;
    const handle = handleOf(this.start, raw);
    const around = handle && this.around();
    const { dx, dy, guides } = around ? snapResize(toRect(raw), handle, around.targets, null, { threshold: around.threshold }) : NONE;
    this.show(guides);
    const placed = { ...raw };
    if (handle?.includes("w")) [placed.x, placed.width] = [raw.x + dx, raw.width - dx];
    else placed.width = raw.width + dx;
    if (handle?.includes("n")) [placed.y, placed.height] = [raw.y + dy, raw.height - dy];
    else placed.height = raw.height + dy;
    this.placed = placed;
    const rest = changes.filter((c) => !("id" in c && c.id === id && (c.type === "position" || c.type === "dimensions")));
    return [
      ...rest,
      { type: "position", id, position: { x: placed.x, y: placed.y } },
      { type: "dimensions", id, resizing: true, setAttributes: true, dimensions: { width: placed.width, height: placed.height } },
    ];
  }
}

const NONE = { dx: 0, dy: 0, guides: [] as Guide[] };

/** The handle that makes `now` of `start`: the edges that are not where they were. */
function handleOf(start: Box, now: Box): Handle | null {
  const moved = (a: number, b: number) => Math.abs(a - b) > 0.01;
  const y = moved(start.y, now.y) ? "n" : moved(start.height, now.height) ? "s" : "";
  const x = moved(start.x, now.x) ? "w" : moved(start.width, now.width) ? "e" : "";
  return y || x ? (`${y}${x}` as Handle) : null;
}
