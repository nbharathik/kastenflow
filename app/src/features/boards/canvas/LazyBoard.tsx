import { lazyNow } from "../../../lib/lazy-now";
import { Wait } from "../../../ui/Wait";

// React Flow and the canvas load with the first board, not with the app.
const BoardCanvas = lazyNow(() => import("./BoardCanvas").then((m) => m.BoardCanvas));

/** A whiteboard, loaded on first use. `embedded`: shown inside a page, its bars away until it is worked on. */
function Board({ path, embedded = false }: { path: string; embedded?: boolean }) {
  return (
    <BoardCanvas waiting={<Wait view label="Opening the board" />} path={path} embedded={embedded} />
  );
}

/** With the way to fetch its code ahead of the first board. */
export const LazyBoard = Object.assign(Board, { load: BoardCanvas.load, ready: BoardCanvas.ready });
