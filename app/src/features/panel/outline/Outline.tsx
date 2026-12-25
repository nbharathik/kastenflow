// The page's outline, its headings from the live editor, and facts about
// the page: counts, dates and where its file is.

import "./outline.css";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { useFlip, useNow } from "../../../lib/flip";
import { relativeTime, stampDay } from "../../../lib/dates";
import { whenIdle } from "../../../lib/idle";
import { scrollMotion } from "../../../lib/motion";
import type { NoteMeta } from "../../../lib/vault/types";
import type { PageEditorHandle } from "../../pages/editor/page-handle";
import { countWords, headingsIn, pageText } from "../../workspace/page/page-dom";

type Root = RefObject<HTMLDivElement | null>;

/** What of the editor the outline and the counts use. Without it they read the page's drawn text. */
export type OutlineEditor = Partial<Pick<PageEditorHandle, "outline" | "pageWords" | "showHeading">>;
type Editor = RefObject<OutlineEditor | null> | undefined;

interface Entry {
  level: number;
  text: string;
  /** Which heading of this text it is (from 1). */
  nth: number;
  /** Only when read from the drawn page. */
  element?: HTMLElement;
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

/** What `read` makes of the page, read again once the page settles: the
 * editor renders after the panel and changes as you type. */
function usePageRead<T>(root: Root, read: (page: HTMLElement) => T, initial: T, same: (a: T, b: T) => boolean, ready: number): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    const update = () => setValue((was) => {
      const next = read(page);
      return same(was, next) ? was : next;
    });
    update();
    return onPageSettled(page, update);
  }, [root, read, same, ready]);
  return value;
}

const NO_HEADINGS: Entry[] = [];

/** A heading by its words; `nth` tells those that say the same apart. */
const keyOf = (h: Entry) => `${h.nth} ${h.text}`;

const sameEntries = (a: Entry[], b: Entry[]) => a.length === b.length && a.every((e, i) => e.text === b[i]!.text && e.level === b[i]!.level && e.nth === b[i]!.nth && e.element === b[i]!.element);

/** The headings of the page: from the editor's document when it is there (its own words, folded sections included), else from the drawn page. */
function entriesOf(editor: Editor) {
  return (page: HTMLElement): Entry[] => {
    const own = editor?.current?.outline?.();
    if (own) return own;
    const seen = new Map<string, number>();
    return headingsIn(page).map((h) => {
      const key = h.text.toLowerCase();
      const nth = (seen.get(key) ?? 0) + 1;
      seen.set(key, nth);
      return { level: h.level, text: h.text, nth, element: h.element };
    });
  };
}

export const Outline = memo(function Outline({ root, editor, ready = 0 }: { root: Root; editor?: Editor; ready?: number }) {
  const read = useMemo(() => entriesOf(editor), [editor]);
  const headings = usePageRead(root, read, NO_HEADINGS, sameEntries, ready);
  const top = Math.min(...headings.map((h) => h.level), 3);
  // Parts that changed places glide. A heading that is being written is another one with each letter: that moves nothing.
  const list = useRef<HTMLOListElement>(null);
  const order = headings.map(keyOf).join("\n");
  const names = headings.map(keyOf).sort().join("\n");
  useFlip(list, order, useNow(names) !== names);
  const go = (h: Entry) => {
    // The editor opens what hides the heading (a fold, a toggle) and scrolls to it.
    if (editor?.current?.showHeading?.(h.text, h.nth)) return;
    h.element?.scrollIntoView({ behavior: scrollMotion(), block: "start" });
  };
  return (
    <section className="kasten-panel-section" aria-label="Outline">
      <h3 className="kasten-panel-label">Outline</h3>
      {headings.length === 0 ? (
        <p className="kasten-panel-empty">Add headings to see an outline.</p>
      ) : (
        <ol ref={list} className="kasten-outline">
          {headings.map((h, i) => (
            <li key={i} data-flip={keyOf(h)} style={{ paddingLeft: `${(h.level - top) * 14}px` }}>
              <button type="button" className={`is-h${h.level}`} onClick={() => go(h)}>
                {h.text}
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
});

const sameText = (a: string, b: string) => a === b;

export const PageFacts = memo(function PageFacts({ note, root, editor, ready = 0 }: { note: NoteMeta; root: Root; editor?: Editor; ready?: number }) {
  const read = useCallback((page: HTMLElement) => editor?.current?.pageWords?.() ?? pageText(page), [editor]);
  const counts = countWords(usePageRead(root, read, "", sameText, ready));
  return (
    <section className="kasten-panel-section" aria-label="About this page">
      <h3 className="kasten-panel-label">Page</h3>
      <dl className="kasten-facts">
        <dt>Words</dt>
        <dd>{counts.words.toLocaleString()}</dd>
        <dt>Characters</dt>
        <dd>{counts.characters.toLocaleString()}</dd>
        <dt>Reading time</dt>
        <dd>{counts.minutes ? `${counts.minutes} min` : "–"}</dd>
        <dt>Created</dt>
        <dd>{note.created ? stampDay(note.created) || note.created : "–"}</dd>
        <dt>Edited</dt>
        <dd title={note.modified ? new Date(note.modified).toLocaleString() : undefined}>{note.modified ? relativeTime(note.modified) : "–"}</dd>
        <dt>File</dt>
        <dd className="kasten-facts-path">{note.path}</dd>
      </dl>
    </section>
  );
});
