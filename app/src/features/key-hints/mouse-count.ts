// How often something that has a key is done with the mouse, and the one line
// that then names the key. One listener counts for the whole window: a control
// that shows a command's key (in its tooltip or at its right) says by that
// which command it is. Kept on this computer: command ids and numbers, no
// more, and never sent anywhere.

import { exampleOpen } from "../../lib/example";
import { editing, modalOpen } from "../../lib/keys";
import { splitTip } from "../../ui/tip";
import { formatBinding, isMac } from "../shortcuts/keymap";
import { GO_KEYS, goLabel, viewName } from "../shortcuts/go-keys";
import { useKeys, writtenKey } from "../shortcuts/store";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { presenting } from "./presenting";

export const HINTS_KEY = "kasten.key-hints";
/** The time by mouse after which the key is named. */
export const TIMES = 5;
/** What was clicked is seen first, then the line. */
export const SAY_AFTER_MS = 900;
/** Somebody who wrote this recently is still writing. */
const WRITING_MS = 4000;
/** The count of a command whose key was named. */
const NAMED = -1;

interface Kept {
  counts: Record<string, number>;
  /** The day a key was last named, as a number: 20260131. */
  day: number;
}

function read(): Kept {
  try {
    const saved = JSON.parse(localStorage.getItem(HINTS_KEY) ?? "{}") as Partial<Kept> | null;
    const counts = Object.entries(saved?.counts ?? {}).filter(([, n]) => Number.isInteger(n));
    return { counts: Object.fromEntries(counts), day: typeof saved?.day === "number" ? saved.day : 0 };
  } catch {
    return { counts: {}, day: 0 };
  }
}

function write(kept: Kept): void {
  try {
    localStorage.setItem(HINTS_KEY, JSON.stringify(kept));
  } catch {
    // Without storage nothing is counted.
  }
}

const counting = () => usePrefs.getState().keyTips && !exampleOpen();
const dayNumber = (now: Date) => now.getFullYear() * 10_000 + (now.getMonth() + 1) * 100 + now.getDate();
/** Keys as text, however they are drawn: "Ctrl+K" and the caps "Ctrl K" are the same. */
const bare = (keys: string) => keys.replace(/[\s+]/g, "");

/** The places with keys of their own, and dialogs, whose rows are not the window's buttons. */
const NOT_HERE = '.ks-editor, .kasten-board, .ProseMirror, [aria-modal="true"], [aria-disabled="true"]';

/** The command whose key a control shows, or null. */
export function commandAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element) || target.closest(NOT_HERE)) return null;
  const control = target.closest<HTMLElement>('button, a, [role="menuitem"], [role="menuitemcheckbox"]');
  if (!control) return null;
  // Under the pointer an empty title stands in for its own (ui/Tooltips.tsx).
  const title = control.getAttribute("title") || (control.dataset.tipTitle ?? "");
  const shown = bare(splitTip(title).keys ?? [...control.querySelectorAll("[data-keys]")].map((part) => part.textContent).join(""));
  if (!shown) return null;
  const mac = isMac();
  for (const [id, [first]] of Object.entries(useKeys.getState().keymap)) if (first && bare(formatBinding(first, mac)) === shown) return id;
  return Object.values(GO_KEYS).find((id) => bare(goLabel(id)) === shown) ?? null;
}

/** A command was run by its key: the person knows it, and counting begins again. */
export function keyUsed(id: string): void {
  if (!counting()) return;
  const kept = read();
  if (!((kept.counts[id] ?? 0) > 0)) return;
  delete kept.counts[id];
  write(kept);
}

let wroteAt = -Infinity;
const busy = () => modalOpen() || presenting() || performance.now() - wroteAt < WRITING_MS;

/** Names the key of `id`, unless one was named today, it was named before, or this is a bad moment: then a later click does. */
async function name(id: string): Promise<void> {
  const { commandLabel } = await import("../shortcuts/catalog");
  const kept = read();
  const today = dayNumber(new Date());
  const keys = writtenKey(id);
  if (!counting() || busy() || !keys || kept.day === today || (kept.counts[id] ?? 0) < TIMES) return;
  write({ counts: { ...kept.counts, [id]: NAMED }, day: today });
  useWorkspace.getState().toast(`“${viewName(commandLabel(id)).replace(/…$/, "")}” has a key: ${keys}`);
}

/** Counts from now on; returns how to stop. */
export function watchMouse(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onClick = (event: MouseEvent) => {
    // A press with the keyboard is a click too, of no clicks; the second of a double click is not another.
    if (event.detail !== 1 || !counting()) return;
    const id = commandAt(event.target);
    if (!id) return;
    const kept = read();
    const count = kept.counts[id] ?? 0;
    if (count === NAMED) return;
    write({ ...kept, counts: { ...kept.counts, [id]: Math.min(count + 1, TIMES) } });
    if (count + 1 < TIMES || kept.day === dayNumber(new Date())) return;
    clearTimeout(timer);
    timer = setTimeout(() => void name(id), SAY_AFTER_MS);
  };
  const onKey = (event: KeyboardEvent) => {
    if (editing(event.target)) wroteAt = performance.now();
  };
  // Before the click does its work, which may take the control away.
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
  return () => {
    clearTimeout(timer);
    wroteAt = -Infinity;
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey, true);
  };
}
