// Where the slide stood in the editor's window the last time one was open, so that the picture shown while a deck opens stands
// exactly where the editor then draws the slide, and nothing jumps.

import { readStored, writeStored } from "../chrome/storage.ts";

/** What the editor keeps above, below and left of the slide's table, in pixels. */
export interface Frame {
  top: number;
  bottom: number;
  left: number;
}

/** The bars, the line of the notes and no filmstrip: for the first deck of all. */
const FIRST: Frame = { top: 85, bottom: 34, left: 0 };

const KEY = "frame";
const isFrame = (value: unknown): value is Frame => {
  const frame = value as Partial<Frame> | null;
  return typeof frame === "object" && frame !== null && [frame.top, frame.bottom, frame.left].every((side) => typeof side === "number" && side >= 0 && side < 2000);
};

export const lastFrame = (): Frame => readStored<Frame>(KEY, FIRST, isFrame);

/** Notes how the editor in `root` stands now. Read while nothing is being laid out: it asks for sizes. */
export function noteFrame(root: HTMLElement): void {
  const stage = root.querySelector<HTMLElement>(".ks-stage");
  if (!stage || root.classList.contains("is-fullscreen")) return;
  const [outer, inner] = [root.getBoundingClientRect(), stage.getBoundingClientRect()];
  if (inner.width === 0 || inner.height === 0) return;
  const strip = root.querySelector<HTMLElement>(".ks-filmstrip-wrap");
  const next = { top: inner.top - outer.top, bottom: outer.bottom - inner.bottom, left: strip ? inner.left - outer.left : lastFrame().left };
  const last = lastFrame();
  if (next.top !== last.top || next.bottom !== last.bottom || next.left !== last.left) writeStored(KEY, next);
}
