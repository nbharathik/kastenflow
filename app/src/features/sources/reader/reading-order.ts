// The order in which highlights are read. Down the page is right for one
// column of text. Where highlights stand beside each other, as in a paper of
// two columns, the page itself says which words come first.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useState } from "react";

import type { Highlight, PdfRect } from "../../../lib/vault/types";
import { idle } from "../pdf/idle";
import { readWords, type PageWords } from "../pdf/words";

/** By page: where in its words each of its highlights begins, by id. */
export type Begins = ReadonlyMap<number, ReadonlyMap<string, number>>;

const NONE: Begins = new Map();
const left = (h: Highlight) => (h.rects.length ? Math.min(...h.rects.map((r) => r[0])) : 0);
const right = (h: Highlight) => (h.rects.length ? Math.max(...h.rects.map((r) => r[2])) : 0);
const top = (h: Highlight) => Math.max(...h.rects.map((r) => r[3]), 0);

/** By page, then as the page's words go where that is known, else down the page (PDF y grows upwards). */
export function readingOrder(list: readonly Highlight[], begins: Begins = NONE): Highlight[] {
  return [...list].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    const at = begins.get(a.page);
    const [x, y] = [at?.get(a.id), at?.get(b.id)];
    return (x !== undefined && y !== undefined && x - y) || top(b) - top(a) || left(a) - left(b);
  });
}

/** The piece of text a highlight's first line begins in: of those on that line, the one nearest its left end. */
function beginOf(words: PageWords, rect: PdfRect | undefined): number | null {
  if (!rect) return null;
  const middle = (rect[1] + rect[3]) / 2;
  let best: number | null = null;
  let nearest = Infinity;
  words.items.forEach(({ box: r, str }, i) => {
    if (!str.trim() || middle < r[1] || middle > r[3]) return;
    const away = Math.max(r[0] - rect[0], rect[0] + 1 - r[2], 0);
    if (away < nearest) [best, nearest] = [i, away];
  });
  return best;
}

/** Where the highlights of one page begin; null when one of them stands on no words, and down the page is all there is to go by. */
export function beginsOn(words: PageWords, list: readonly Highlight[]): Map<string, number> | null {
  const out = new Map<string, number>();
  for (const h of list) {
    const at = beginOf(words, h.rects[0]);
    if (at === null) return null;
    out.set(h.id, at);
  }
  return out;
}

const beside = (list: readonly Highlight[]) => list.some((a) => list.some((b) => right(a) <= left(b)));

/** Reads the pages on which highlights stand beside each other. */
export function useBegins(doc: PDFDocumentProxy | null, byPage: ReadonlyMap<number, readonly Highlight[]>): Begins {
  const [begins, setBegins] = useState(NONE);
  useEffect(() => {
    if (!doc) return;
    let gone = false;
    void (async () => {
      const found = new Map<number, ReadonlyMap<string, number>>();
      for (const [page, list] of byPage) {
        if (page < 1 || page > doc.numPages || !beside(list)) continue;
        await idle();
        if (gone) return;
        const at = beginsOn(await readWords(doc, page), list);
        if (at) found.set(page, at);
      }
      if (!gone) setBegins((was) => (was.size + found.size === 0 ? was : found));
    })().catch(() => {
      // A page that cannot be read shows that itself; its highlights go down the page.
    });
    return () => {
      gone = true;
    };
  }, [doc, byPage]);
  return begins;
}
