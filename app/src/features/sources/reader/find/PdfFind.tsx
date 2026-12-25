// Find in a PDF, from match to match: Enter and Shift+Enter, F3 and Ctrl+G.
// It begins at the page in view, or with the words picked there, and shows
// the first match while the rest of the PDF is still being read. Escape
// closes it and leaves the reader at the match. "Aa" matches case and "ab"
// whole words, as in the find bar of a page and kept with it.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { say } from "../../../../lib/say";
import { useNews } from "../../../../lib/use-kept";
import type { PdfRect } from "../../../../lib/vault/types";
import { IconButton } from "../../../../ui/Button";
import { OptionButtons, optionsAfter } from "../../../pages/editor/find/OptionButtons";
import { readFindOptions, writeFindOptions, type FindOptions } from "../../../pages/editor/find/options";
import { selectedText } from "../../pdf/selection";
import { readWords } from "../../pdf/words";
import { firstMatch, fold, knownText, matchBoxes, matchesIn, needlesOf, placeOf, search, stepFrom, type At, type Findings } from "./engine";

import "./find.css";
import { Said } from "../../../../ui/Said";

/** What the pages show of a search. */
export interface FindShown {
  /** The PDF it was looked for in. */
  doc: PDFDocumentProxy;
  /** The boxes of each match on a page. A page not read yet has none; a newer FindShown follows once it is. */
  boxes(page: number): readonly PdfRect[][];
  /** The match the reader is at. */
  at: { page: number; index: number } | null;
  version: number;
}

interface Props {
  doc: PDFDocumentProxy;
  /** The page in view. */
  current: number;
  onMatches(shown: FindShown | null): void;
  /** Goes to a match: its page, and its first box there. */
  onGo(page: number, rect: PdfRect): void;
  onClose(): void;
  /** Is given what Ctrl+F does while the bar is open: its words selected, or the words picked in the page. */
  focusRef?: RefObject<(() => void) | null>;
}

/** After the last letter typed. */
const PAUSE_MS = 120;
/** Longer picks are a passage to mark, not words to find. */
const MOST_PICKED = 200;
const NONE: readonly PdfRect[][] = [];

interface Search {
  needles: readonly string[];
  options: FindOptions;
  found: Findings;
  at: At | null;
}

/** The words picked in this reader, and where they begin. */
function picked(reader: Element | null): { text: string; page: number; offset: number } | null {
  const selection = window.getSelection();
  if (!reader || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const page = start?.closest<HTMLElement>(".kasten-pdf-page");
  if (!page || !reader.contains(page)) return null;
  const text = selectedText(range, reader);
  if (!text || text.length > MOST_PICKED) return null;
  const before = document.createRange();
  before.setStart(page, 0);
  before.setEnd(range.startContainer, range.startOffset);
  return { text, page: Number(page.dataset.page), offset: Math.max(0, fold(selectedText(before, reader)).length - 1) };
}

/** What stands beside the field. */
function status(query: string, now: Search | null): string {
  if (!query.trim() || !now) return "";
  const { found, at } = now;
  if (found.total === 0) {
    if (!found.done) return "Searching…";
    if (found.empty) return "This PDF has no text to search";
    return found.failed > 0 ? `No results; ${found.failed} ${found.failed === 1 ? "page" : "pages"} could not be read` : "No results";
  }
  const count = found.done && at ? `${placeOf(found, at)} of ${found.total}` : `${found.total} so far…`;
  return at ? `${count} · page ${at.page}` : count;
}

export function PdfFind({ doc, current, onMatches, onGo, onClose, focusRef }: Props) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState(readFindOptions);
  const [now, setNow] = useState<Search | null>(null);
  // Counts the pages whose boxes came in, so that the pages are told.
  const [read, setRead] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Where looking begins: the last match gone to, or the page in view. */
  const from = useRef({ page: current, offset: 0 });
  const boxes = useRef({ needles: [] as readonly string[], pages: new Map<number, PdfRect[][] | null>() });
  const back = useRef<HTMLElement | null>(null);
  /** The words the last finished search was for. */
  const finished = useRef<{ doc: PDFDocumentProxy; query: string; options: FindOptions } | null>(null);
  const looked = useRef(doc);
  /** A step past the pages read so far, taken when they are there. */
  const waiting = useRef(false);
  const version = useRef(0);
  const opened = useNews();
  const live = useRef({ now, current, onGo, onMatches, onClose });
  live.current = { now, current, onGo, onMatches, onClose };

  const show = (next: Search | null) => {
    live.current.now = next;
    setNow(next);
  };

  /** The boxes of a page's matches, once its words are read; null when they cannot be. */
  const boxesOf = async ({ needles, options }: Pick<Search, "needles" | "options">, page: number): Promise<PdfRect[][] | null> => {
    if (boxes.current.needles !== needles) boxes.current = { needles, pages: new Map() };
    const { pages } = boxes.current;
    const known = pages.get(page);
    if (known) return known;
    pages.set(page, null);
    try {
      const made = matchBoxes(await readWords(doc, page), needles, options);
      pages.set(page, made);
      if (boxes.current.pages === pages && made.length > 0) setRead((n) => n + 1);
      return made;
    } catch {
      // The page itself says when it cannot be drawn; it is tried again when it is next asked for.
      pages.delete(page);
      return null;
    }
  };

  const go = (search: Search, at: At) => {
    const next = { ...search, at };
    show(next);
    from.current = { page: at.page, offset: matchesIn(knownText(doc, at.page, search.options) ?? "", search.needles, search.options)[at.index]?.start ?? 0 };
    void boxesOf(search, at.page).then(async (found) => {
      // Another reader of the same page may be on its way with the boxes.
      const all = found ?? matchBoxes(await readWords(doc, at.page), search.needles, search.options);
      const rect = all[at.index]?.[0];
      if (rect && live.current.now?.at === at) live.current.onGo(at.page, rect);
      // A page that cannot be read says so itself.
    }).catch(() => {});
  };

  const step = (by: 1 | -1) => {
    const { now: search } = live.current;
    if (!search?.at) return;
    const next = stepFrom(search.found, search.at, by);
    if (next) go(search, next);
    else waiting.current = by > 0;
  };

  const take = () => {
    const pick = picked(root.current?.closest(".kasten-reader") ?? null);
    if (pick) {
      from.current = { page: pick.page, offset: pick.offset };
      setQuery(pick.text);
    }
    input.current?.focus({ preventScroll: true });
    // The field has the picked words only after it is drawn again.
    setTimeout(() => input.current?.select(), 0);
  };

  useEffect(() => {
    if (!opened()) return;
    const had = document.activeElement;
    // Only a place in this reader: from anywhere else the reader itself takes the focus as the bar closes.
    back.current = had instanceof HTMLElement && root.current?.closest(".kasten-reader")?.contains(had) && !root.current.contains(had) ? had : null;
    take();
  }, []);
  useEffect(() => {
    if (!focusRef) return;
    focusRef.current = take;
    return () => {
      focusRef.current = null;
    };
  });

  // The keys for next and previous work in the pages too.
  useEffect(() => {
    const reader = root.current?.closest<HTMLElement>(".kasten-reader");
    if (!reader) return;
    const onKey = (event: KeyboardEvent) => {
      const g = (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "g";
      if (!g && !(event.key === "F3" && !event.ctrlKey && !event.metaKey && !event.altKey)) return;
      event.preventDefault();
      event.stopPropagation();
      step(event.shiftKey ? -1 : 1);
    };
    reader.addEventListener("keydown", onKey);
    return () => reader.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const last = finished.current;
    if (last?.doc === doc && last.query === query && last.options === options) return;
    finished.current = null;
    waiting.current = false;
    // Read again from a changed file: what was found stood in the one before.
    if (looked.current !== doc) show(null);
    looked.current = doc;
    const needles = needlesOf(query, options);
    if (needles.length === 0) return show(null);
    const stop = new AbortController();
    const timer = setTimeout(() => {
      // Scrolled away since the last match: from the page in view.
      if (Math.abs(live.current.current - from.current.page) > 1) from.current = { page: live.current.current, offset: 0 };
      let at: At | null = null;
      const news = (found: Findings) => {
        if (stop.signal.aborted) return;
        // Steps taken meanwhile count.
        if (live.current.now?.needles === needles) at = live.current.now.at;
        const search: Search = { needles, options, found, at };
        if (found.done) {
          finished.current = { doc, query, options };
          const said = status(query, { ...search, at: at ?? firstMatch(doc, found, needles, from.current, options) });
          say(said, { about: "find" });
        }
        const next = at ? (waiting.current ? stepFrom(found, at, 1) : null) : firstMatch(doc, found, needles, from.current, options);
        if (!next) return show(search);
        waiting.current = false;
        go(search, next);
      };
      // A PDF closed meanwhile ends the search with it.
      void search(doc, needles, from.current.page, news, stop.signal, options).catch(() => {});
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [doc, query, options]);

  const needles = now?.needles;
  const by = now?.options;
  const at = now?.at ?? null;
  const shown = useMemo((): FindShown | null => {
    if (!needles || !by) return null;
    return {
      doc,
      boxes(page) {
        const kept = boxes.current.needles === needles ? boxes.current.pages.get(page) : undefined;
        if (kept) return kept;
        // Asked while the pages are drawn: read after it.
        if (kept === undefined) queueMicrotask(() => live.current.now?.needles === needles && void boxesOf({ needles, options: by }, page));
        return NONE;
      },
      at,
      version: ++version.current,
    };
  }, [needles, by, at, read]);
  useEffect(() => {
    live.current.onMatches(shown);
  }, [shown]);

  const close = () => {
    onMatches(null);
    const to = back.current;
    onClose();
    if (to?.isConnected) to.focus({ preventScroll: true });
  };
  const choose = (next: FindOptions) => {
    setOptions(next);
    writeFindOptions(next);
  };
  const none = !now || now.found.total === 0;

  return (
    <div ref={root} className="kasten-pdf-find" role="search" aria-label="Find in this PDF" onPointerUp={(e) => e.stopPropagation()}>
      <input
        ref={input}
        className="kasten-pdf-find-field"
        aria-label="Find in this PDF"
        placeholder="Find in this PDF"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.select();
          } else {
            const next = optionsAfter(e, options);
            if (!next) return;
            e.preventDefault();
            choose(next);
          }
        }}
      />
      <Said about="find" className="kasten-pdf-find-count">
        {status(query, now)}
      </Said>
      <OptionButtons options={options} onChoose={choose} />
      <IconButton icon="chevron-up" size="sm" label="Previous match" title="Previous match (Shift+Enter)" disabled={none} onClick={() => step(-1)} />
      <IconButton icon="chevron-down" size="sm" label="Next match" title="Next match (Enter)" disabled={none} onClick={() => step(1)} />
      <IconButton icon="close" size="sm" label="Close find" onClick={close} />
    </div>
  );
}
