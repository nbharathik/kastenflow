// Dragging cards with pointer events, no library and no HTML5 drag and drop,
// so it feels the same in every webview: a press that travels a few pixels
// lifts the card, which then follows the pointer exactly; a gap opens where it
// would land, the others make room; near their edges the board and the column
// scroll; let go, it glides from the pointer into its place. Escape or leaving
// the window takes it back. All of that is done to the page itself, so
// carrying a card redraws nothing in React until it is dropped.

import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

import { nudge, scrollerOf, SLOP, swallowClick } from "../../../../ui/pointer-drag";
import { closeGap, laidOut, openGap, spotAt, type Laid, type Spot } from "./gap";
import { ghostOf, type Ghost } from "./ghost";

export interface DragHost {
  /** The cards a press on this one carries, in the order shown: all picked ones, or itself. */
  carries(path: string): readonly string[];
  /** Whether a card can be put between two others by hand. */
  free(): boolean;
  /** Where the view puts the card in a column itself; null when that cannot be said. */
  own(path: string, column: string): Spot | null;
  /** They were let go over a column, at a place in it when one was chosen. */
  drop(paths: readonly string[], column: string, spot: Spot | null): void;
}

export interface CardDrag {
  /** A press on a card: it becomes a drag once the pointer travels. */
  press(event: ReactPointerEvent<HTMLElement>): void;
  /** A column was drawn again: cards new on the page make way too. */
  redrawn(column: string): void;
}

interface Session {
  path: string;
  pointer: number;
  /** The column it starts in (its `data-column`). */
  from: string;
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** Where the pointer holds the card, so that it stays under it. */
  grabX: number;
  grabY: number;
  /** What the pointer was last over, where the page cannot say what is at a point. */
  target: EventTarget | null;
  ghost: Ghost | null;
  moving: ReadonlySet<string>;
  over: HTMLElement | null;
  /** What scrolls the board up and down, where its columns do not scroll themselves: a page. */
  pane: HTMLElement | null;
  laid: Map<HTMLElement, Laid | null>;
  /** Where the view itself puts it in each column it was over. */
  owns: Map<string, Spot | null>;
  spot: Spot | null;
  /** The gap shown, in one word. */
  shown: string;
  frame: number;
  finish(land: boolean): void;
}

const cardIn = (root: HTMLElement | null, path: string) => root?.querySelector<HTMLElement>(`[data-card="${CSS.escape(path)}"]`) ?? null;

export function useCardDrag(root: RefObject<HTMLElement | null>, host: DragHost): CardDrag {
  const latest = useRef(host);
  useLayoutEffect(() => {
    latest.current = host;
  });
  const active = useRef<Session | null>(null);
  const settling = useRef<Ghost | null>(null);
  // Leaving the view mid-drag puts the card back.
  useEffect(
    () => () => {
      active.current?.finish(false);
      settling.current?.drop();
    },
    [],
  );

  const show = useCallback(
    (s: Session, force = false) => {
      if (!s.ghost || !root.current) return;
      const column = s.over && !s.over.hasAttribute("data-refuses") ? s.over : null;
      const laidOf = (el: HTMLElement) => {
        if (!s.laid.has(el)) s.laid.set(el, laidOut(el, s.moving));
        return s.laid.get(el) ?? null;
      };
      const laid = column && laidOf(column);
      const home = column?.dataset.column === s.from;
      if (!column || !laid) s.spot = null;
      else if (latest.current.free()) s.spot = spotAt(laid, s.y - s.grabY);
      else if (home) s.spot = null;
      else {
        const key = column.dataset.column!;
        if (!s.owns.has(key)) s.owns.set(key, latest.current.own(s.path, key));
        s.spot = s.owns.get(key)!;
      }
      // Where it stood stays open while it can land nowhere else.
      const stood = home && !latest.current.free();
      const word = column ? `${column.dataset.column} ${stood ? "" : `${s.spot?.before} ${s.spot?.after}`}` : "";
      if (word === s.shown && !force) return;
      s.shown = word;
      for (const el of root.current.querySelectorAll<HTMLElement>("[data-column]")) {
        const here = el === column;
        if (!here && !s.laid.has(el) && !el.querySelector("[data-carried]")) continue;
        const its = laidOf(el);
        if (its) openGap(its, here && !stood ? s.spot : null, s.ghost.height, here && stood ? s.path : null);
      }
    },
    [root],
  );

  const press = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const from = event.currentTarget.dataset.column;
      const target = event.target as HTMLElement;
      const card = target.closest<HTMLElement>("[data-card]");
      // Modifier clicks open the card elsewhere; they never drag. Nor does a card's own button (`data-hit` is the card itself as one).
      if (!card || from === undefined || target.closest("button:not([data-hit]), a, input, [data-pick]") || active.current) return;
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      settling.current?.drop();
      const path = card.dataset.card!;
      const { clientX: x, clientY: y } = event;

      const hit = () => {
        const found = document.elementFromPoint?.(s.x, s.y) ?? (s.target instanceof Element ? s.target : null);
        const column = found?.closest<HTMLElement>("[data-column]") ?? null;
        const inside = found !== null && root.current?.contains(found) === true;
        // Between two columns it is still over the one it was over.
        const over = column && inside ? column : inside ? s.over : null;
        if (over !== s.over) {
          s.over?.removeAttribute("data-over");
          s.over = over;
          over?.setAttribute("data-over", over.dataset.column === s.from ? "home" : over.hasAttribute("data-refuses") ? "refused" : "");
        }
        show(s);
      };
      const lift = () => {
        const box = card.getBoundingClientRect();
        s.grabX = s.x0 - box.left;
        s.grabY = s.y0 - box.top;
        const carried = latest.current.carries(path);
        s.moving = new Set(carried);
        s.ghost = ghostOf(card, carried.length);
        s.pane = root.current && scrollerOf(root.current);
        root.current?.setAttribute("data-carrying", "");
        document.getSelection()?.removeAllRanges();
        for (const one of carried) cardIn(root.current, one)?.closest("[data-flip]")?.setAttribute("data-carried", "");
      };
      const scroll = () => {
        s.frame = 0;
        if (!s.ghost) return;
        const board = root.current?.querySelector<HTMLElement>("[data-board]");
        const list = s.over?.querySelector<HTMLElement>("[data-cards]");
        const sideways = board ? nudge(board, "x", s.x) : false;
        const down = (list !== null && list !== undefined && nudge(list, "y", s.y)) || (s.pane !== null && nudge(s.pane, "y", s.y));
        if (!sideways && !down) return;
        hit();
        s.frame = requestAnimationFrame(scroll);
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== s.pointer) return;
        // Let go somewhere the page never heard of it.
        if ((e.buttons & 1) === 0) return s.finish(false);
        s.x = e.clientX;
        s.y = e.clientY;
        s.target = e.target;
        if (!s.ghost) {
          if (Math.hypot(s.x - s.x0, s.y - s.y0) < SLOP) return;
          lift();
        }
        e.preventDefault();
        s.ghost!.to(s.x - s.grabX, s.y - s.grabY);
        hit();
        if (!s.frame && typeof requestAnimationFrame === "function") s.frame = requestAnimationFrame(scroll);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== s.pointer) return;
        s.x = e.clientX;
        s.y = e.clientY;
        s.target = e.target;
        if (s.ghost) hit();
        s.finish(true);
      };
      const onCancel = () => s.finish(false);
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        // Escape belongs to a drag; a mere press lets it through.
        if (s.ghost) {
          e.preventDefault();
          e.stopPropagation();
        }
        s.finish(false);
      };

      const s: Session = {
        path,
        pointer: event.pointerId,
        from,
        x0: x,
        y0: y,
        x,
        y,
        grabX: 0,
        grabY: 0,
        target,
        ghost: null,
        moving: new Set(),
        over: null,
        pane: null,
        laid: new Map(),
        owns: new Map(),
        spot: null,
        shown: "",
        frame: 0,
        finish: (land) => {
          if (active.current !== s) return;
          active.current = null;
          if (s.frame) cancelAnimationFrame(s.frame);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onCancel);
          window.removeEventListener("keydown", onKey, true);
          window.removeEventListener("blur", onCancel);
          const { ghost, over } = s;
          over?.removeAttribute("data-over");
          if (!ghost) return; // A click, not a drag: the click opens the card.
          swallowClick();
          const board = root.current;
          const to = over?.dataset.column;
          const lands = land && over && to !== undefined && !over.hasAttribute("data-refuses") && (to !== s.from || s.spot !== null || s.moving.size > 1);
          if (lands) {
            // At once, so that the card stands in its place in this same frame, where the gap was: nothing around it moves.
            board?.setAttribute("data-dropping", "");
            board?.removeAttribute("data-carrying");
            flushSync(() => latest.current.drop([...s.moving], to, s.spot));
          } else {
            board?.removeAttribute("data-carrying");
            // Back it goes, and the others with it.
            board?.setAttribute("data-returning", "");
          }
          if (board) closeGap(board);
          board?.removeAttribute("data-dropping");
          const card = cardIn(board, path);
          const slot = card?.closest<HTMLElement>("[data-flip]") ?? null;
          slot?.setAttribute("data-landing", "");
          settling.current = ghost;
          ghost.settle(card, () => {
            if (settling.current === ghost) settling.current = null;
            slot?.removeAttribute("data-landing");
            board?.removeAttribute("data-returning");
          });
        },
      };
      active.current = s;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("blur", onCancel);
    },
    [root, show],
  );

  const redrawn = useCallback(
    (column: string) => {
      const s = active.current;
      if (!s?.ghost) return;
      for (const el of s.laid.keys()) if (el.dataset.column === column) s.laid.delete(el);
      show(s, true);
    },
    [show],
  );

  return { press, redrawn };
}
