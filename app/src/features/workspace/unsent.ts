// Words begun and not sent yet: a thought in the capture box, a to-do in "Add
// a to-do", a comment. Leaving the view closes the box; coming back, by any
// way, finds the words there, also after the app was closed. They stay on this
// computer, and another vault never sees them. A page keeps its typing itself
// (page/unsaved.ts).

import { useCallback, useEffect, useRef, useState } from "react";

import { inTauri } from "../../lib/api";
import { fileRoot } from "../../lib/vault/file-url";
import { usePlaceState } from "./place-state";
import { useWorkspace } from "./store";

const unsent = new Map<string, string>();

const PREFIX = "kasten.draft:";
/** By vault: what is meant for one never turns up in another. */
const at = (key: string) => `${PREFIX}${fileRoot() ?? ""}\u0000${key}`;

function stored(key: string): string {
  try {
    return inTauri() ? (localStorage.getItem(at(key)) ?? "") : "";
  } catch {
    return "";
  }
}

function keep(key: string, words: string): void {
  if (words) unsent.set(key, words);
  else unsent.delete(key);
  // The browser preview starts fresh, as its vault does.
  if (!inTauri()) return;
  try {
    // The start of an action means nothing later.
    if (words.trim() && !words.startsWith("/")) localStorage.setItem(at(key), words);
    else localStorage.removeItem(at(key));
  } catch {
    // Storage full or blocked: the words last as long as the window does.
  }
}

/** The words waiting for the vault in the folder `from` go with it to `to`; a box that has words there already keeps them. */
export function carryUnsent(from: string, to: string): void {
  const start = `${PREFIX}${from}\u0000`;
  for (const was of Object.keys(localStorage).filter((key) => key.startsWith(start))) {
    const there = `${PREFIX}${to}\u0000${was.slice(start.length)}`;
    if (localStorage.getItem(there) === null) localStorage.setItem(there, localStorage.getItem(was)!);
    localStorage.removeItem(was);
  }
}

useWorkspace.subscribe((state, before) => {
  if (before.client && state.client !== before.client) unsent.clear();
});

/** Whether words wait in the box named `key`, which is not drawn now. */
export const hasUnsent = (key: string): boolean => (unsent.get(key) ?? stored(key)) !== "";

/** As `useState("")`, for the words in a box named `key`. They are kept as they are written, not when the box closes: a box
 * that closes because its words were sent and opened has them emptied after it is gone. */
export function useUnsent(key: string): [string, (words: string | ((now: string) => string)) => void] {
  const [text, setText] = useState(() => unsent.get(key) ?? stored(key));
  const latest = useRef({ key, text });
  const write = useCallback((words: string | ((now: string) => string)) => {
    const now = latest.current;
    now.text = typeof words === "string" ? words : words(now.text);
    keep(now.key, now.text);
    setText(now.text);
  }, []);
  // The same box, now for something else (a to-do for another project): the words go along.
  useEffect(() => {
    const now = latest.current;
    if (now.key === key) return;
    keep(now.key, "");
    now.key = key;
    keep(key, now.text);
  }, [key]);
  return [text, write];
}

/** Where a field for new things is open (null: nowhere), kept for Back while its `words` are half written. `back` says it is
 * open because of them, not because it was just asked for: then it does not take the focus. */
export function useUnsentAt<T>(name: string, words: string): [at: T | null, open: (at: T | null) => void, back: boolean] {
  const [kept, setKept] = usePlaceState<T | null>(name, null);
  const [came, setCame] = useState<"open" | "shut" | null>(kept === null ? null : words ? "open" : "shut");
  const open = useCallback(
    (at: T | null) => {
      setCame(null);
      setKept(() => at);
    },
    [setKept],
  );
  return [came === "shut" ? null : kept, open, came === "open"];
}
