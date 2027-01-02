// Each section of Home keeps the height it had last time until what it lists
// is read, so that nothing below it moves as the parts come in. The same where
// one stands in a page (HomePart.tsx).

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

import { useTaskRows } from "../dashboard/task-rows";
import { useWorkspace } from "../workspace/store";

const KEY = "kasten.home-room";
/** After the lists are read: the time the last parts take to be drawn. */
const SETTLE_MS = 600;
/** As long as the to-dos are waited for: without a part that lists them nobody asks for them. */
const LISTED_MS = 2400;

type Room = Readonly<Record<string, number>>;

function lastRoom(): Room {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof kept === "object" && kept !== null ? Object.fromEntries(Object.entries(kept).filter(([, h]) => typeof h === "number" && h > 0 && h < 2000)) : {};
  } catch {
    // Nothing kept: the sections take the room they need.
    return {};
  }
}

/** Keeps the heights of the sections under `root`; those of the others stay as they are kept. */
function keep(root: HTMLElement | null): void {
  const was = lastRoom();
  const room: Record<string, number> = { ...was };
  for (const { dataset, offsetHeight } of root?.querySelectorAll<HTMLElement>("[data-section]") ?? []) {
    if (offsetHeight > 0) room[dataset.section!] = offsetHeight;
    else delete room[dataset.section!];
  }
  if (JSON.stringify(room) === JSON.stringify(was)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(room));
  } catch {
    // Not kept: next time the sections grow as they come.
  }
}

/** Whether what Home lists is read, and drawn. */
function useSettled(): boolean {
  const read = useWorkspace((s) => s.ready);
  const listed = useTaskRows((s) => s.rows !== null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!read) return;
    const timer = setTimeout(() => setSettled(true), listed ? SETTLE_MS : LISTED_MS);
    return () => clearTimeout(timer);
  }, [read, listed]);
  return settled;
}

const NONE: Room = {};

/** The height each section under `root` keeps for now, and whether everything is there: none is kept then. */
export function useKeptRoom(root: RefObject<HTMLElement | null>): { room: Room; settled: boolean } {
  const settled = useSettled();
  const [room] = useState(lastRoom);
  useLayoutEffect(() => {
    if (!settled) return;
    const el = root.current;
    // As it is a moment later, and again as Home is left: ticked to-dos and new pages changed it since.
    const first = setTimeout(() => keep(el), SETTLE_MS);
    return () => {
      clearTimeout(first);
      keep(el);
    };
  }, [root, settled]);
  return { room: settled ? NONE : room, settled };
}
