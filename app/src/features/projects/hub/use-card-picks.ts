// Picking cards in the gallery of projects, with the keys every list has: X or
// Ctrl+Space picks one, Shift with an arrow a run, Ctrl+A all, Esc lets go, and
// S, D and Del act on what is picked, or else on the card the focus is on.

import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { usePrefs } from "../../workspace/prefs";
import { nextIndex } from "./hub-keys";

export type CardAct = "status" | "date" | "trash";

interface Options {
  /** The projects in the order they are shown. */
  order: readonly string[];
  /** The card a key goes to, where the cards say so themselves; else a grid of `columns`. */
  next?(key: string, folder: string): string | null;
  columns?(): number;
  rows?: number;
  /** Moves the focus to a card. */
  focus(folder: string): void;
  act(kind: CardAct, folders: readonly string[]): void;
  pin(folder: string): void;
}

const LETTERS: Record<string, CardAct> = { s: "status", d: "date" };

export function useCardPicks({ order, next: go, columns, rows, focus, act, pin }: Options) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  /** Where a run began, and what was picked before it. */
  const run = useRef<{ from: string; before: ReadonlySet<string> } | null>(null);
  // A project that is filtered out, or gone, is not picked any more.
  const picked = useMemo(() => new Set(order.filter((folder) => chosen.has(folder))), [order, chosen]);
  const latest = useRef({ order, picked });
  latest.current = { order, picked };

  const clear = useCallback(() => {
    run.current = null;
    setChosen(new Set());
  }, []);
  const extend = useCallback((from: string, to: string) => {
    const now = latest.current;
    if (run.current === null || !now.order.includes(run.current.from)) run.current = { from, before: now.picked };
    const [a, b] = [now.order.indexOf(run.current.from), now.order.indexOf(to)];
    setChosen(new Set([...run.current.before, ...now.order.slice(Math.min(a, b), Math.max(a, b) + 1)]));
  }, []);
  /** Picks a card or lets it go; `through` picks all from the last one to it. */
  const pick = useCallback(
    (folder: string, through = false) => {
      if (through && run.current) return extend(folder, folder);
      const next = new Set(latest.current.picked);
      const on = !next.delete(folder);
      if (on) next.add(folder);
      run.current = on ? { from: folder, before: next } : null;
      setChosen(next);
    },
    [extend],
  );
  const all = () => setChosen(new Set(order));
  /** What an action is for: the picked ones, else this one. */
  const subjects = (folder: string) => (picked.size > 0 ? [...picked] : [folder]);

  /** Runs before the cards' own keys; true when it took the key. */
  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    const folder = event.target instanceof HTMLElement ? event.target.dataset.card : undefined;
    const index = folder === undefined ? -1 : order.indexOf(folder);
    if (folder === undefined || index < 0 || event.altKey) return false;
    const mod = event.ctrlKey || event.metaKey;
    const letter = event.key.toLowerCase();
    const letters = !mod && !event.shiftKey && usePrefs.getState().singleKeys;
    const once = (does: () => void) => {
      if (!event.repeat) does();
    };
    if (mod && event.key === " ") once(() => pick(folder));
    else if (mod && !event.shiftKey && letter === "a") all();
    else if (event.shiftKey && !mod) {
      if (!event.key.startsWith("Arrow")) return false;
      const at = go ? null : nextIndex(event.key, index, order.length, columns?.() ?? 1, rows ?? 1);
      const to = go ? go(event.key, folder) : at === null ? null : order[at]!;
      if (to === null) return false;
      extend(folder, to);
      focus(to);
    } else if (mod) return false;
    else if (event.key === "Escape" && picked.size > 0) clear();
    else if (event.key === "Delete") once(() => act("trash", subjects(folder)));
    else if (letters && letter === "x") once(() => pick(folder));
    else if (letters && letter === "p" && picked.size > 0) once(() => picked.forEach(pin));
    else if (letters && LETTERS[letter]) once(() => act(LETTERS[letter]!, subjects(folder)));
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  return { picked, pick, all, clear, onKey };
}
