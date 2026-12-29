// Each section of Home keeps the height it had last time until what it lists
// is read, so that nothing below it moves as the parts come in.

import { useLayoutEffect, useState, type RefObject } from "react";

import { useTaskRows } from "../dashboard/task-rows";
import { useWorkspace } from "../workspace/store";

const KEY = "kasten.home-room";
/** After the lists are read: the time the last parts take to be drawn. */
const SETTLE_MS = 600;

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

function keep(root: HTMLElement | null): void {
  const room: Record<string, number> = {};
  for (const cell of root?.querySelectorAll<HTMLElement>("[data-section]") ?? []) if (cell.offsetHeight > 0) room[cell.dataset.section!] = cell.offsetHeight;
  if (Object.keys(room).length === 0) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(room));
  } catch {
    // Not kept: next time the sections grow as they come.
  }
}

/** The height each section under `root` keeps for now; empty once everything is there. */
export function useKeptRoom(root: RefObject<HTMLElement | null>): Room {
  const read = useWorkspace((s) => s.ready);
  const listed = useTaskRows((s) => s.rows !== null);
  const [room, setRoom] = useState(lastRoom);
  useLayoutEffect(() => {
    if (!read || !listed) return;
    const el = root.current;
    const timer = setTimeout(() => setRoom((was) => (Object.keys(was).length === 0 ? was : {})), SETTLE_MS);
    // As it is a moment later, and again as Home is left: ticked to-dos and new pages changed it since.
    const first = setTimeout(() => keep(el), 2 * SETTLE_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(first);
      keep(el);
    };
  }, [root, read, listed]);
  return room;
}
