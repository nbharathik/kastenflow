// The words of a small box that nobody has sent yet (a quick note, a comment):
// they are on this computer with every key, so that closing the app, or going
// to another view, does not lose them. A page keeps its typing itself
// (features/workspace/page/unsaved.ts).

import { useCallback, useLayoutEffect, useRef, useState, type SetStateAction } from "react";

import { inTauri } from "./api";
import { fileRoot } from "./vault/file-url";

const PREFIX = "kasten.draft:";
/** By vault: what is meant for one never turns up in another. */
const at = (key: string) => `${PREFIX}${fileRoot() ?? ""}\u0000${key}`;

function read(key: string): string {
  try {
    return inTauri() ? (localStorage.getItem(at(key)) ?? "") : "";
  } catch {
    return "";
  }
}

function write(key: string, text: string): void {
  // The browser preview starts fresh, as its vault does.
  if (!inTauri()) return;
  try {
    if (text.trim()) localStorage.setItem(at(key), text);
    else localStorage.removeItem(at(key));
  } catch {
    // Storage full or blocked: the words last as long as the box does.
  }
}

/** The words waiting for the vault in the folder `from` go with it to `to`; a box that has words there already keeps them. */
export function carryDrafts(from: string, to: string): void {
  const start = `${PREFIX}${from}\u0000`;
  for (const was of Object.keys(localStorage).filter((key) => key.startsWith(start))) {
    const there = `${PREFIX}${to}\u0000${was.slice(start.length)}`;
    if (localStorage.getItem(there) === null) localStorage.setItem(there, localStorage.getItem(was)!);
    localStorage.removeItem(was);
  }
}

/** The state of a text box whose words wait under `key` until they are emptied. `keeps`: which words are worth it. What is set after
 * the box is gone still counts: a note is often kept only once its field has left the screen. */
export function useDraft(key: string, keeps: (text: string) => boolean = () => true): [string, (next: SetStateAction<string>) => void] {
  const [box, setBox] = useState(() => ({ key, text: read(key) }));
  let shown = box;
  // The same box, now for something else (another page).
  if (box.key !== key) setBox((shown = { key, text: read(key) }));
  const latest = useRef(shown);
  useLayoutEffect(() => {
    latest.current = shown;
  });
  const set = useCallback(
    (next: SetStateAction<string>) => {
      // An answer that comes after the box went on to something else is about what it was for before.
      const mine = latest.current.key === key;
      const text = typeof next === "function" ? next(mine ? latest.current.text : read(key)) : next;
      write(key, keeps(text) ? text : "");
      if (mine) setBox((latest.current = { key, text }));
    },
    // `keeps` says the same each time.
    [key],
  );
  return [shown.text, set];
}
