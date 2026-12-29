// The connector tool: a press anywhere on a thing starts a connection, and
// letting go on another one joins them. A click does as well as a drag: the
// first picks where it starts, the next where it ends. Let go on empty board,
// it makes a sticky there, joined and ready to write on. The connection leaves
// and enters by the sides that face each other. Escape gives up.

import { useReactFlow } from "@xyflow/react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { useBoardState } from "../context";
import { holds, shownRect, thingAt } from "../model/geometry";
import type { BoardController } from "../state/controller";
import { connect } from "../state/gestures";
import { addJoined } from "../state/making";
import { setTool } from "../state/tools";
import { CHROME } from "./usePointerTools";

type Point = { x: number; y: number };

/** The connection being drawn, in the board's own units. */
export interface Joining {
  from: string;
  /** The thing it would join, or null over empty board. */
  to: string | null;
  at: Point;
}

/** A press that moves less than this, in pixels, was a click. */
const CLICK = 5;

export function useConnector(board: BoardController, presenting: boolean) {
  const flow = useReactFlow();
  const on = useBoardState((s) => s.tool === "connect") && !presenting;
  const [joining, setJoining] = useState<Joining | null>(null);
  const live = useRef<{ from: string; press: Point | null; dragged: boolean } | null>(null);

  const forget = () => {
    live.current = null;
    setJoining(null);
  };
  // Another tool, Escape, or the window losing the focus gives it up.
  useEffect(() => {
    if (!on) return;
    window.addEventListener("blur", forget);
    return () => {
      window.removeEventListener("blur", forget);
      forget();
    };
  }, [on]);

  const place = (event: ReactPointerEvent) => flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });

  /** What a connection from `from` would join at `at`; the section it starts in is ground. */
  const target = (from: string, at: Point): string | null => {
    const thing = thingAt(board.doc.nodes, at, board.store.getState().hidden);
    const source = board.node(from);
    if (!thing || !source || (thing.kind === "group" && !thing.collapsed && holds(shownRect(thing), shownRect(source)))) return null;
    return thing.id;
  };

  const finish = (from: string, at: Point) => {
    const to = target(from, at);
    // Back on what it started from: still going.
    if (to === from) return;
    forget();
    // One connection, and the pointer selects again.
    setTool(board, "select");
    if (to) connect(board, from, to);
    else void addJoined(board, from, at);
  };

  return {
    joining: on ? joining : null,
    onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
      if (!on || event.button !== 0 || (event.target as HTMLElement).closest(CHROME)) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        // The rest of the gesture comes here, even off the board.
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // A pointer already up: its click still counts.
      }
      const at = place(event);
      const press = { x: event.clientX, y: event.clientY };
      if (live.current) {
        live.current = { ...live.current, press, dragged: false };
        return;
      }
      const thing = thingAt(board.doc.nodes, at, board.store.getState().hidden);
      if (!thing) return board.deps.toast("Start a connection on a card, a sticky or a shape");
      live.current = { from: thing.id, press, dragged: false };
      setJoining({ from: thing.id, to: null, at });
    },
    onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
      const now = live.current;
      if (!now) return;
      if (now.press && Math.hypot(event.clientX - now.press.x, event.clientY - now.press.y) > CLICK) now.dragged = true;
      const at = place(event);
      const to = target(now.from, at);
      setJoining({ from: now.from, to: to === now.from ? null : to, at });
    },
    onPointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
      const now = live.current;
      if (!now?.press) return;
      now.press = null;
      const at = place(event);
      // A click where it starts leaves the line on the pointer; a drag that comes back there gives up.
      if (target(now.from, at) === now.from) return now.dragged ? forget() : undefined;
      finish(now.from, at);
    },
    onPointerCancel: forget,
  };
}
