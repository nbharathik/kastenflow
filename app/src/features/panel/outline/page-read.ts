// What the outline and the facts read from the open page: its headings and
// its words, read again each time typing pauses. One look at the page serves
// everything that reads it.

import { useEffect, useState, type RefObject } from "react";

import { whenIdle } from "../../../lib/idle";
import type { PageEditorHandle } from "../../pages/editor/page-handle";
import { fenceAfter, type Fence } from "../../workspace/links";
import { readable } from "../../workspace/names";
import { headingsIn } from "../../workspace/page/page-dom";

export type Root = RefObject<HTMLDivElement | null>;

/** What of the editor the outline and the counts use. Without it they read the page's drawn text. */
export type OutlineEditor = Partial<Pick<PageEditorHandle, "outline" | "pageWords" | "showHeading">>;
export type Editor = RefObject<OutlineEditor | null> | undefined;

export interface Entry {
  level: number;
  text: string;
  /** Which heading of this text it is (from 1). */
  nth: number;
}

/** One observer of a page's body, shared by everything that reads it, so a pause in typing makes one look. */
const watched = new WeakMap<HTMLElement, { listeners: Set<() => void>; stop: () => void }>();

function onPageSettled(page: HTMLElement, listener: () => void): () => void {
  let entry = watched.get(page);
  if (!entry) {
    const listeners = new Set<() => void>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let drop = () => {};
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      drop();
      timer = setTimeout(() => {
        // The headings and the words of the whole page: read when no key waits for an answer.
        drop = whenIdle(() => {
          for (const each of [...listeners]) each();
        }, 1000);
      }, 200);
    });
    observer.observe(page, { childList: true, subtree: true, characterData: true });
    entry = {
      listeners,
      stop: () => {
        observer.disconnect();
        clearTimeout(timer);
        drop();
      },
    };
    watched.set(page, entry);
  }
  const mine = entry;
  mine.listeners.add(listener);
  return () => {
    mine.listeners.delete(listener);
    if (mine.listeners.size === 0) {
      mine.stop();
      watched.delete(page);
    }
  };
}

/** What `read` makes of the page, read again once the page settles. While the editor is still coming
 * `read` answers null, and `start` (the page's file) stands in, so nothing moves when it is there. */
export function usePageRead<T>(root: Root, read: (page: HTMLElement) => T | null, start: () => T, same: (a: T, b: T) => boolean, ready: number): T {
  const [value, setValue] = useState<T>(() => (root.current && read(root.current)) ?? start());
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    const update = () =>
      setValue((was) => {
        const next = read(page);
        return next === null || same(was, next) ? was : next;
      });
    update();
    return onPageSettled(page, update);
  }, [root, read, same, ready]);
  return value;
}

/** Numbers headings that have the same text. */
function numbered(headings: Iterable<{ level: number; text: string }>): Entry[] {
  const seen = new Map<string, number>();
  return [...headings].map(({ level, text }) => {
    const key = text.toLowerCase();
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    return { level, text, nth };
  });
}

/** The headings of the page: from the editor's document when it is there (its own words, folded sections included), else from the drawn page. */
export const entriesOf = (editor: Editor) => (page: HTMLElement): Entry[] | null =>
  editor?.current?.outline?.() ?? (page.querySelector(".ProseMirror") ? numbered(headingsIn(page)) : null);

/** The headings 1 to 3 of a page's Markdown, for the moment before its editor is there. */
export function entriesInText(body: string): Entry[] {
  const out: { level: number; text: string }[] = [];
  let fence: Fence | null = null;
  for (const line of body.split(/\r?\n/)) {
    const [after, marker] = fenceAfter(fence, line);
    fence = after;
    const found = marker || fence ? null : /^(#{1,3})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
    const text = found && readable(found[2]!);
    if (text) out.push({ level: found![1]!.length, text });
  }
  return numbered(out);
}

/** Where each entry is drawn; null for one that is not (its section is folded away). */
export function drawnEntries(entries: readonly Entry[], page: HTMLElement | null): (HTMLElement | null)[] {
  const drawn = headingsIn(page);
  let from = 0;
  return entries.map((entry) => {
    const at = drawn.findIndex((h, i) => i >= from && h.level === entry.level && h.text === entry.text);
    if (at < 0) return null;
    from = at + 1;
    return drawn[at]!.element;
  });
}
