// "Page" under Turn into, and "Move to page…": the editor says which blocks,
// and the page that made it, which knows its file, has them moved. The menu
// offers the two only when there is a page to do it.

import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";

import type { LinkProvider, PickedBlocks } from "../links";
import { blocksIn, type BlocksAt } from "../menus/block-range";
import { blockLines, canMoveOut, wordsOf } from "./block-lines";
import { titleOfBlocks } from "./title";

type Move = NonNullable<LinkProvider["moveBlocks"]>;

const movers = new WeakMap<EditorView, { ctx: Ctx; move: Move }>();

export function setBlockMover(view: EditorView, ctx: Ctx, move: Move | undefined): void {
  if (move) movers.set(view, { ctx, move });
  else movers.delete(view);
}

/** Moves the blocks of `range`, to a new page or to one the person chooses; null where they cannot be. */
export function moverFor(view: EditorView, range: BlocksAt): { move(to: "new" | "choose"): void; hasWords: boolean } | null {
  const mover = movers.get(view);
  const { doc } = view.state;
  if (!mover || !view.editable || !canMoveOut(doc, range)) return null;
  const blocks = blocksIn(doc, range).filter((node) => node.type.name !== "paragraph" || wordsOf(node) !== "");
  return {
    hasWords: blocks.some((node) => wordsOf(node) !== ""),
    move: (to) => {
      const picked: PickedBlocks = { title: titleOfBlocks(blocks), count: blocks.length, lines: (body) => blockLines(mover.ctx, doc, range, body) };
      void mover.move(picked, to);
    },
  };
}
