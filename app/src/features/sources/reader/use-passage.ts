// The words selected in the reader, by pointer or by keys, as a highlight that
// may be made of them. It may run over pages; those in between that are not
// drawn are read from the PDF.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type RefObject } from "react";

import type { Highlight, HighlightColor } from "../../../lib/vault/types";
import { said } from "../../../lib/said";
import { say } from "../../../lib/say";
import { viewBox, type Transform } from "../pdf/geometry";
import { joinPages } from "../pdf/join";
import { completeParts, selectedText, selectionParts, wholeWords, type PagePart } from "../pdf/selection";
import { useSources } from "../store";
import { moveSelection, showSelection, startSelecting } from "./keyboard-selection";

export interface Passage {
  parts: PagePart[];
  /** All its parts, once pages that are not drawn were read. */
  whole: Promise<PagePart[]>;
  /** Its last line, in window pixels. */
  anchor: { left: number; top: number; width: number; height: number };
}

interface Options {
  doc: PDFDocumentProxy | null;
  path: string;
  sheet: RefObject<HTMLDivElement | null>;
  scroller: RefObject<HTMLDivElement | null>;
  transformOf(page: number): Transform;
}

const NONE: readonly number[] = [];

/** The selection's range when it has words on the pages. */
function rangeIn(sheet: HTMLElement | null): Range | null {
  const selection = window.getSelection();
  if (!sheet || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  return range.intersectsNode(sheet) && (sheet.contains(range.startContainer) || sheet.contains(range.endContainer)) ? range : null;
}

const pageOf = (node: Node | null, sheet: HTMLElement): number | null => {
  const el = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(".kasten-pdf-page");
  return el && sheet.contains(el) ? Number(el.dataset.page) : null;
};

export function usePassage({ doc, path, sheet, scroller, transformOf }: Options) {
  const [passage, setPassage] = useState<Passage | null>(null);
  /** Selecting by keys. */
  const [byKeys, setByKeys] = useState(false);
  const [pins, setPins] = useState<readonly number[]>(NONE);

  // The pages where the selection starts and ends stay drawn: with their words gone, the browser would move its ends.
  useEffect(() => {
    const changed = () => {
      const pages = sheet.current;
      const selection = window.getSelection();
      const next = pages && selection && !selection.isCollapsed ? [pageOf(selection.anchorNode, pages), pageOf(selection.focusNode, pages)].filter((n) => n !== null) : NONE;
      setPins((was) => (was.length === next.length && was.every((n, i) => n === next[i]) ? was : next));
    };
    document.addEventListener("selectionchange", changed);
    return () => document.removeEventListener("selectionchange", changed);
  }, [sheet]);

  /** Where the last highlight made by keys ends: the next one is selected from there. */
  const ended = useRef<{ page: number; rect: PagePart["rects"][number] } | null>(null);
  const latest = useRef(transformOf);
  latest.current = transformOf;
  /** Takes what is selected now; false when that is nothing. */
  const read = useCallback((): boolean => {
    const pages = sheet.current;
    const range = rangeIn(pages);
    const parts = range && pages ? selectionParts(range, pages, latest.current) : [];
    const last = parts.at(-1);
    const rect = last?.rects.at(-1);
    const el = last && pages?.querySelector(`:scope > .kasten-pdf-page[data-page="${last.page}"]`);
    if (!doc || !last || !rect || !el) {
      setPassage(null);
      return false;
    }
    const page = el.getBoundingClientRect();
    const box = viewBox(latest.current(last.page), rect);
    setPassage({ parts, whole: completeParts(doc, parts), anchor: { left: page.left + box.left, top: page.top + box.top, width: box.width, height: box.height } });
    return true;
  }, [doc, sheet]);

  const drop = useCallback(() => {
    setPassage(null);
    setByKeys(false);
    if (rangeIn(sheet.current)) window.getSelection()?.removeAllRanges();
  }, [sheet]);

  /** Makes the highlight. A comment stays in its box until the vault has it. */
  const highlight = async (color: HighlightColor, comment: string | null): Promise<Highlight | null> => {
    if (!passage) return null;
    const made = passage;
    if (comment === null) drop();
    // One on a single page is painted at once.
    let parts = made.parts;
    if (parts.length > 1) {
      try {
        parts = await made.whole;
      } catch (err) {
        // Better none than one that leaves a page out unsaid.
        said("Could not highlight this passage, as a page in it could not be read")(err);
        return null;
      }
    }
    const end = parts.at(-1);
    ended.current = byKeys && end ? { page: end.page, rect: end.rects.at(-1)! } : null;
    const kept = await useSources.getState().addParts(
      path,
      wholeWords(parts).map((part, i) => ({ ...part, color, comment: i === 0 ? comment : null })),
    );
    // Another passage may have been selected meanwhile.
    if (kept && comment !== null) setPassage((now) => (now === made ? null : now));
    return kept;
  };

  const told = () => say(window.getSelection()?.toString() ?? "", { about: "pdf-selection" });

  /** Selects the word after the last highlight made by keys, while that is in view. */
  const goOn = (pages: HTMLElement, view: DOMRect): boolean => {
    const el = ended.current && pages.querySelector(`:scope > .kasten-pdf-page[data-page="${ended.current.page}"]`);
    if (!el) return false;
    const page = el.getBoundingClientRect();
    const box = viewBox(latest.current(ended.current!.page), ended.current!.rect);
    const top = page.top + box.top;
    return top >= view.top && top < view.bottom && startSelecting(pages, { top, left: page.left + box.left + box.width - 3 }) && moveSelection(pages, "ArrowRight", false);
  };

  /** Starts at `at` (a highlight, in window pixels), after the last one made, or at the top of the view. */
  const startByKeys = (at?: { top: number; left: number }) => {
    const [pages, root] = [sheet.current, scroller.current];
    if (!pages || !root) return;
    const view = root.getBoundingClientRect();
    if (!rangeIn(pages) && !(!at && goOn(pages, view)) && !startSelecting(pages, at ?? { top: view.top })) return say("There is no text here to select");
    setByKeys(true);
    read();
    told();
  };

  const arrow = (key: string, grow: boolean): boolean => {
    const pages = sheet.current;
    // What was selected with the pointer can be made longer by keys too.
    if (!pages || !rangeIn(pages) || (!byKeys && !(grow && passage)) || !moveSelection(pages, key, grow)) return false;
    if (scroller.current) showSelection(scroller.current);
    read();
    told();
    return true;
  };

  /** Copies the words as they are read, with spaces where lines end. */
  const onCopy = (event: ClipboardEvent) => {
    const pages = sheet.current;
    const range = rangeIn(pages);
    if (!range || !pages) return;
    const pagesIn = passage ? passage.parts : [];
    const gap = pagesIn.some((part, i) => i > 0 && part.page !== pagesIn[i - 1]!.page + 1);
    event.preventDefault();
    event.clipboardData.setData("text/plain", selectedText(range, pages));
    // Pages that are not drawn are read first, and the words put there again whole.
    if (gap) void passage?.whole.then((parts) => navigator.clipboard?.writeText(joinPages(parts.map((part) => part.text)))).catch(() => {});
  };

  return { passage, byKeys, pins, read, drop, highlight, startByKeys, arrow, onCopy };
}
