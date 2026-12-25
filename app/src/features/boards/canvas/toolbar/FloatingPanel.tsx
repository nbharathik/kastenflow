// A panel that opens from a button of a bar over the board. The board clips
// what is in it, so the panel is drawn over the window, measured, and put on
// the side of its button with room for it: above, below, or, where it fits on
// neither, as near as the window allows. It follows its button as the view moves.

import { useStore } from "@xyflow/react";
import { useLayoutEffect, useRef, useState, type HTMLAttributes, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";

import { boxOf } from "../../../browser/bounds";
import { useOccludes } from "../../../browser/occlusion";

/** Between the button and the panel, and to the window's edge. */
const GAP = 8;
const EDGE = 8;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PanelPlace {
  left: number;
  top: number;
  side: "above" | "below";
}

/** Where a panel of `size` goes at `anchor`, centred on it: on the side asked for when it fits, else on the other, else on the one with more room, kept inside. */
export function placePanel(anchor: Box, size: { width: number; height: number }, room: { width: number; height: number }, wanted: "above" | "below"): PanelPlace {
  const above = anchor.top - GAP - EDGE;
  const below = room.height - EDGE - GAP - anchor.top - anchor.height;
  const space = { above, below };
  const other = wanted === "above" ? "below" : "above";
  const side = space[wanted] >= size.height ? wanted : space[other] >= size.height || space[other] > space[wanted] ? other : wanted;
  const top = side === "above" ? anchor.top - GAP - size.height : anchor.top + anchor.height + GAP;
  const within = (at: number, length: number, all: number) => Math.max(EDGE, Math.min(at, all - EDGE - length));
  return { left: within(anchor.left + anchor.width / 2 - size.width / 2, size.width, room.width), top: within(top, size.height, room.height), side };
}

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** What it opens from. */
  anchor: RefObject<HTMLElement | null>;
  /** The side it opens on when both have room. */
  side?: "above" | "below";
  panel?: Ref<HTMLDivElement>;
}

export function FloatingPanel({ anchor, side = "above", panel, className = "", children, ...rest }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useStore((s) => s.transform);
  const [place, setPlace] = useState<PanelPlace | null>(null);
  useOccludes(true, () => (box.current ? boxOf(box.current.getBoundingClientRect()) : null));
  useLayoutEffect(() => {
    const el = box.current;
    const at = anchor.current?.getBoundingClientRect();
    // Its own size: it is still growing into view when it is measured.
    if (el && at) setPlace(placePanel(at, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, side));
  }, [anchor, side, view]);
  return createPortal(
    <div
      {...rest}
      ref={(el) => {
        box.current = el;
        if (typeof panel === "function") panel(el);
        else if (panel) panel.current = el;
      }}
      className={`kasten-pop kasten-board-layer is-floating is-${place?.side ?? side} ${className}`}
      style={{ left: place?.left ?? 0, top: place?.top ?? 0 }}
    >
      {children}
    </div>,
    document.body,
  );
}
