// The edge of a panel at the side, which makes it wider or narrower: dragged,
// moved with the arrow keys, or pressed twice for the usual width (as every
// ResizeHandle). It stands in the panel, which is positioned and takes its
// width from `--side-<of>`, with the usual one beside it:
//
//   .kasten-journal-days { position: relative; width: var(--side-days, clamp(260px, 30%, 400px)); }
//
// The width is kept on this computer, and is the same wherever that panel
// stands. With too little room for it the panel is narrower for as long, so
// that what stands beside it keeps `rest`.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";

import { ResizeHandle } from "./ResizeHandle";

const KEY = "kasten.sides";

type Widths = Record<string, number | undefined>;

function saved(): Widths {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return Object.fromEntries(Object.entries(kept && typeof kept === "object" ? kept : {}).filter(([, width]) => typeof width === "number" && width > 0));
  } catch {
    return {};
  }
}

/** How wide each panel was made; none for one with its usual width. */
const useSides = create<Widths>()(() => saved());

function keep(of: string, width: number | undefined): void {
  useSides.setState({ [of]: width });
  try {
    // Another window may have kept one of its own meanwhile.
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), [of]: width }));
  } catch {
    // Storage can be off: the panel has its usual width next time.
  }
}

/** The width that the panel `of` was given, for the room kept until its code is there. */
export const useSideWidth = (of: string): number | undefined => useSides((s) => s[of]);

/** The widest `panel` can be now, with `rest` left for what has the room beside it. */
function widest(panel: HTMLElement, rest: number): number {
  const now = panel.offsetWidth;
  // Not drawn: there is nothing to go by.
  if (now === 0) return Infinity;
  const beside = getComputedStyle(panel).position === "relative" && [...panel.parentElement!.children].find((el) => el !== panel && Number(getComputedStyle(el).flexGrow) > 0);
  return (beside ? now + beside.clientWidth : (panel.offsetParent?.clientWidth ?? window.innerWidth)) - rest;
}

interface Props {
  /** The panel's own name, for its width. */
  of: string;
  label: string;
  /** The edge of the panel it stands on. */
  edge: "left" | "right";
  min: number;
  max: number;
  /** What stands beside the panel keeps this much. */
  rest: number;
}

export function SideEdge({ of, label, edge, min, max, rest }: Props) {
  const handle = useRef<HTMLDivElement>(null);
  const wanted = useSides((s) => s[of]);
  const [shown, setShown] = useState(0);
  const width = shown || wanted || min;
  /** How it was before the edge was moved. */
  const before = useRef<{ wanted: number | undefined; width: number } | null>(null);

  useLayoutEffect(() => {
    const { style } = handle.current!.parentElement!;
    if (wanted) style.setProperty(`--side-${of}`, `clamp(${min}px, ${wanted}px, 100% - ${rest}px)`);
    else style.removeProperty(`--side-${of}`);
  }, [of, wanted, min, rest]);

  // As wide as it is seen, which its usual width and the room decide too.
  useEffect(() => {
    const panel = handle.current!.parentElement!;
    const watch = new ResizeObserver(() => setShown(panel.offsetWidth));
    watch.observe(panel);
    return () => watch.disconnect();
  }, []);

  return (
    <ResizeHandle
      ref={handle}
      label={label}
      edge={edge}
      width={width}
      min={min}
      max={max}
      initial={() => keep(of, undefined)}
      onChange={(next) => {
        before.current ??= { wanted, width };
        useSides.setState({ [of]: Math.max(min, Math.min(next, widest(handle.current!.parentElement!, rest))) });
      }}
      onCommit={() => {
        const was = before.current;
        before.current = null;
        if (!was) return;
        const now = useSides.getState()[of];
        // Where it was, or put back with Escape: what is kept for it stays, also when that is nothing.
        if (now === was.width) useSides.setState({ [of]: was.wanted });
        else keep(of, now);
      }}
    />
  );
}
