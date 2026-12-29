// Blocks of a page on their way out of the page editor: dragged by their handle, dragged as selected words, or copied. A drag by the
// handle follows the pointer and is no drag of the browser's (see block-drag.ts of the page editor), so what wants to take one, such as
// a slide beside the page, says so here and is told where the pointer is. A drag of words and a copy carry the same on their own data.

import { useWorkspace } from "./store";

/** The type that a drag of words and a copy carry the blocks under. The slide editor reads it (`PAGE_BLOCKS_TYPE` there). */
export const PAGE_BLOCKS_TYPE = "application/x-kasten-blocks";

export interface PageBlocks {
  /** The path of the page they are from. */
  page: string;
  markdown: string;
}

/** A place that takes blocks let go over it. The pointer's place is in the window's coordinates. */
export interface BlockTarget {
  /** Whether the blocks could be let go here; the place shows it. */
  over(blocks: PageBlocks, x: number, y: number): boolean;
  /** They are not over it any more. */
  leave(): void;
  /** They were let go here; false when the place does not take them. */
  drop(blocks: PageBlocks, x: number, y: number): boolean;
}

const targets = new Set<BlockTarget>();

/** Lets `target` take blocks; returns how to stop. */
export function takeBlocks(target: BlockTarget): () => void {
  targets.add(target);
  return () => {
    targets.delete(target);
    target.leave();
  };
}

/** Tells the places where the blocks are; whether one of them would take them there. */
export function blocksOver(blocks: PageBlocks, x: number, y: number): boolean {
  let taken = false;
  for (const target of targets) {
    if (!taken && target.over(blocks, x, y)) taken = true;
    else target.leave();
  }
  return taken;
}

/** The blocks are let go; whether a place took them. */
export function dropBlocks(blocks: PageBlocks, x: number, y: number): boolean {
  blocksGone();
  return [...targets].some((target) => target.drop(blocks, x, y));
}

/** The drag ended, or went back to the page. */
export function blocksGone(): void {
  for (const target of targets) target.leave();
}

/** The path of the page that an editor knows by its key: its id, or its path while it is a draft. */
export function pathOfPage(key: string): string {
  const { notes } = useWorkspace.getState();
  return (notes.find((note) => note.path === key) ?? notes.find((note) => note.id === key))?.path ?? key;
}
