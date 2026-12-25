// Words begun and not sent yet: a thought in the capture box, a to-do in "Add
// a to-do", a comment. Leaving the view closes the box; coming back, by any
// way, finds the words there. They are in this window's memory only, and
// another vault never sees them.

import { useCallback, useEffect, useRef, useState } from "react";

import { useWorkspace } from "./store";

const unsent = new Map<string, string>();

const keep = (key: string, words: string): void => void (words ? unsent.set(key, words) : unsent.delete(key));

useWorkspace.subscribe((state, before) => {
  if (before.client && state.client !== before.client) unsent.clear();
});

/** As `useState("")`, for the words in a box named `key`. They are kept as they are written, not when the box closes: a box
 * that closes because its words were sent and opened has them emptied after it is gone. */
export function useUnsent(key: string): [string, (words: string | ((now: string) => string)) => void] {
  const [text, setText] = useState(() => unsent.get(key) ?? "");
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
