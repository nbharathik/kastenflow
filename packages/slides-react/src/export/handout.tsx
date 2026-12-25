// Handouts: slides on a portrait page of paper. One to a page with its speaker notes under it, on more pages when they are long, or two,
// three or six to a page; with three there are lines beside each slide to write on. The same page is printed, put in a PDF and shown as
// the preview, so its look is written on the elements and not in a style sheet.

import type { Deck } from "@kasten-slides/wasm";
import type { CSSProperties, JSX } from "react";

import { inline, withoutClicks } from "../present/notes.tsx";
import { SlideBoundary, SlideView, type ImageUrl } from "../render/index.ts";
import type { PrintPage } from "./print.tsx";

/** How many slides a page of a handout has. */
export type PerPage = 2 | 3 | 6;

/** A4 portrait in CSS pixels. */
export const PAPER = { w: 794, h: 1123 };
const EDGE = 48;
const FOOT = 40;
const INNER = { w: PAPER.w - 2 * EDGE, h: PAPER.h - EDGE - FOOT };

/** One page of paper. */
export interface Sheet {
  pages: PrintPage[];
  /** The notes under its slide. A page with notes and no slide goes on with those of the page before. */
  notes?: string;
  /** The slide the notes are of. */
  number?: number;
}

const NOTES = { size: 13, line: 19.5, gap: 28, head: 26 };
/** How many letters of the notes a line has room for, a little fewer than fit; one of a Chinese, Japanese or Korean script is as wide as two. */
const LETTERS = 100;
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60]/;
const widthOf = (text: string): number => Array.from(text).reduce((sum, letter) => sum + (WIDE.test(letter) ? 2 : 1), 0);

/** The notes as pieces that each fill no more lines than there is room for: `first` lines on the slide's own page, `rest` on the ones after. */
export function piecesOf(notes: string, first: number, rest: number): string[] {
  const pieces: string[] = [];
  let piece = "";
  let used = 0;
  let room = first;
  const push = (): void => {
    pieces.push(piece.trimEnd());
    piece = "";
    used = 0;
    room = rest;
  };
  for (const paragraph of notes.split("\n")) {
    const words = paragraph.split(/(?<=\s)/);
    let column = 0;
    let begun = false;
    for (const word of words) {
      const width = widthOf(word.trimEnd());
      if (!begun || column + width > LETTERS) {
        // A word longer than a line goes over as many as it needs.
        const lines = Math.max(1, Math.ceil(width / LETTERS));
        if (used + lines > room && used > 0) push();
        used += lines;
        column = 0;
        begun = true;
      }
      piece += word;
      column = column + widthOf(word) > LETTERS ? widthOf(word) % LETTERS : column + widthOf(word);
    }
    piece += "\n";
  }
  push();
  return pieces.filter((text, i) => i === 0 || text !== "");
}

/** One line of the notes as it is read on paper: the marks of a list and a heading are drawn, not written out. */
function noteLine(line: string, key: number): JSX.Element {
  const [, indent = "", mark = "", words = line] = /^(\s*)([-*+] |#{1,6} )?(.*)$/.exec(line) ?? [];
  const heading = mark.startsWith("#");
  return (
    <div key={key} style={heading ? { fontWeight: 600 } : undefined}>
      {indent}
      {mark && !heading ? "•  " : ""}
      {words === "" ? "\u00a0" : inline(words, `${key}.`)}
    </div>
  );
}

/** The pages of paper for these pages of slides. */
export function sheetsOf(deck: Deck, pages: readonly PrintPage[], perPage?: PerPage): Sheet[] {
  if (perPage !== undefined) return Array.from({ length: Math.ceil(pages.length / perPage) }, (_, i) => ({ pages: pages.slice(i * perPage, (i + 1) * perPage) }));
  const slide = (INNER.w / deck.size.w) * deck.size.h;
  const lines = (height: number): number => Math.max(1, Math.floor((height - NOTES.head) / NOTES.line));
  const first = lines(INNER.h - slide - NOTES.gap - 16);
  return pages.flatMap((page) =>
    piecesOf(withoutClicks(page.slide.notes ?? "").trim(), first, lines(INNER.h - 16)).map((notes, i) => ({ pages: i === 0 ? [page] : [], notes, number: page.number })),
  );
}

const text = (size: number, color: string): CSSProperties => ({ font: `${size}px/1.5 system-ui, sans-serif`, color });

/** The columns and rows of a page with this many slides, the gaps between them, and how wide a slide can be there. */
const GRIDS: Record<PerPage, { columns: number; rows: number; gap: number; lines: boolean }> = {
  2: { columns: 1, rows: 2, gap: 32, lines: false },
  3: { columns: 1, rows: 3, gap: 28, lines: true },
  6: { columns: 2, rows: 3, gap: 28, lines: false },
};

interface SheetProps {
  deck: Deck;
  sheet: Sheet;
  perPage?: PerPage | undefined;
  /** Its place among the pages of paper, from 1, and how many there are. */
  at: number;
  of: number;
  imageUrl: ImageUrl;
}

export function SheetView({ deck, sheet, perPage, at, of, imageUrl }: SheetProps): JSX.Element {
  const count = deck.slides.filter((slide) => !slide.hidden).length;
  const { w, h } = deck.size;
  const slide = (page: PrintPage, left: number, top: number, width: number): JSX.Element => {
    const scale = width / w;
    return (
      <div key={`${page.slide.id}:${page.step ?? "-"}`}>
        <div style={{ position: "absolute", left, top, width, height: h * scale, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
            <SlideBoundary size={deck.size} on={[page.slide]}>
              <SlideView deck={deck} slide={page.slide} number={page.number} count={count} step={page.step} mode="export" imageUrl={imageUrl} />
            </SlideBoundary>
          </div>
        </div>
        <div style={{ position: "absolute", left, top, width, height: h * scale, boxSizing: "border-box", border: "1px solid #c8c8c8" }} />
      </div>
    );
  };
  const body = (): JSX.Element[] => {
    if (perPage === undefined) {
      const [page] = sheet.pages;
      const top = page ? EDGE + (INNER.w / w) * h + NOTES.gap : EDGE;
      return [
        ...(page ? [slide(page, EDGE, EDGE, INNER.w)] : []),
        <div key="notes" className="ks-print-notes" style={{ position: "absolute", left: EDGE, top, width: INNER.w }}>
          <div style={{ ...text(11, "#666"), marginBottom: 6 }}>{sheet.notes ? `Notes to slide ${sheet.number ?? ""}${page ? "" : ", continued"}` : ""}</div>
          <div style={{ ...text(NOTES.size, "#222"), whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{sheet.notes?.split("\n").map(noteLine)}</div>
        </div>,
      ];
    }
    const { columns, rows, gap, lines } = GRIDS[perPage];
    const cell = { w: (INNER.w - gap * (columns - 1)) / columns, h: (INNER.h - 24 - gap * (rows - 1)) / rows };
    const width = Math.min(lines ? cell.w * 0.6 : cell.w, (cell.h / h) * w);
    return sheet.pages.flatMap((page, i) => {
      const left = EDGE + (i % columns) * (cell.w + gap) + (lines ? 0 : (cell.w - width) / 2);
      const top = EDGE + Math.floor(i / columns) * (cell.h + gap);
      const beside = EDGE + width + gap;
      const drawn = [slide(page, left, top, width)];
      if (!lines) return drawn;
      const room = (width / w) * h;
      return [
        ...drawn,
        ...Array.from({ length: Math.floor(room / 26) }, (_, n) => <div key={`${i}-${n}`} style={{ position: "absolute", left: beside, top: top + (n + 1) * 26, width: PAPER.w - EDGE - beside, height: 1, background: "#c8c8c8" }} />),
      ];
    });
  };
  return (
    <div style={{ position: "relative", width: PAPER.w, height: PAPER.h, overflow: "hidden", background: "#fff" }}>
      {body()}
      <div style={{ ...text(11, "#666"), position: "absolute", left: EDGE, right: EDGE, bottom: 20, display: "flex", justifyContent: "space-between", gap: 24 }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{deck.title}</span>
        <span>{`${at} / ${of}`}</span>
      </div>
    </div>
  );
}
