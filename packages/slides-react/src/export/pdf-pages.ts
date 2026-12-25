// A deck as a PDF, or as a PDF of handouts: each page drawn by the renderer the editor uses, with its words over it so that they can be
// found and copied, its links, and the slides as bookmarks.

import type { Deck } from "@kasten-slides/wasm";
import { createElement } from "react";

import { slideTitle } from "../editor/dialogs/slide-title.ts";
import { deckLanguage } from "../languages.ts";
import { withoutClicks } from "../present/notes.tsx";
import { nothingToShow } from "../present/plan.ts";
import { SlideView } from "../render/index.ts";
import { safeLink } from "../text/links.ts";
import { PAPER, SheetView, sheetsOf } from "./handout.tsx";
import { type ExportJob, roomFor } from "./job.ts";
import { languageOf } from "./language.ts";
import { type PdfLink, type PdfPage, pdfOf } from "./pdf.ts";
import { type PageLink, readPage } from "./pdf-words.ts";
import { type PngTools, pageDrawer } from "./png.ts";
import { type PrintOptions, isHandout, pagesOf } from "./print.tsx";
import { pixelsOf, rasterizeJpeg } from "./raster.ts";

/** How sharp a page is: pixels to a unit. Paper has more units to a page than a slide has. */
const SLIDE_SCALE = 3;
const PAPER_SCALE = 2.5;
/** Points to a CSS pixel: paper is given its true size. */
const PAPER_POINTS = 0.75;

const TOO_LARGE = "This deck is too large for one PDF: its pages are over 512 MB together. Use Print… and “Save as PDF” instead.";
export const DRAWING = "Drawing the slides";

export interface PdfTools extends Pick<PngTools, "images" | "read" | "raster" | "styles" | "katex"> {
  words?: typeof readPage;
}

export interface MadePdf {
  bytes: Uint8Array;
  warnings: string[];
}

/** Everything the deck says, to tell its language by. */
const textOf = (deck: Deck): string => `${deck.title} ${deck.slides.map((slide) => `${slideTitle(slide)} ${withoutClicks(slide.notes ?? "")}`).join(" ")}`;

/** The links of a page that go somewhere from a file: to the web, and to slides that are in it. A page of the notes is not in the file. */
function linksOf(links: readonly PageLink[], pageOfSlide: ReadonlyMap<string, number>): PdfLink[] {
  return links.flatMap(({ href, ...box }): PdfLink[] => {
    const address = safeLink(href);
    if (address === null || /^page:/i.test(address)) return [];
    if (!/^slide:/i.test(address)) return [{ ...box, to: address }];
    const page = pageOfSlide.get(address.slice("slide:".length).trim());
    return page === undefined ? [] : [{ ...box, to: page }];
  });
}

/** Makes the file. `writing` is told when all the pages are drawn and only the file is left to write. */
export async function deckPdf(deck: Deck, options: PrintOptions, tools: PdfTools = {}, job: ExportJob = {}, writing?: () => Promise<void>): Promise<MadePdf> {
  const { words = readPage } = tools;
  const pages = pagesOf(deck, options);
  const nothing = nothingToShow(deck, pages.length);
  if (nothing !== null) throw new Error(nothing);
  const handout = isHandout(options);
  const size = handout ? PAPER : deck.size;
  const scale = handout ? PAPER_SCALE : SLIDE_SCALE;
  const points = handout ? PAPER_POINTS : 1;
  const count = deck.slides.filter((slide) => !slide.hidden).length;
  const sheets = handout ? sheetsOf(deck, pages, options.perPage) : pages.map((page) => ({ pages: [page] }));
  const pageOfSlide = new Map<string, number>();
  sheets.forEach((sheet, i) => sheet.pages.forEach(({ slide }) => pageOfSlide.has(slide.id) || pageOfSlide.set(slide.id, i)));

  const drawer = await pageDrawer(deck, pages.map((page) => page.slide), { raster: rasterizeJpeg, ...tools });
  const weigh = roomFor(TOO_LARGE);
  const pixels = pixelsOf(size.w, size.h, scale) ?? size;
  const made: PdfPage[] = [];
  for (const [i, sheet] of sheets.entries()) {
    job.signal?.throwIfAborted();
    const [page] = sheet.pages;
    const { html, bytes } = await drawer.draw(
      sheet.pages.map(({ slide }) => slide),
      (imageUrl) =>
        handout || !page
          ? createElement(SheetView, { deck, sheet, perPage: options.perPage, at: i + 1, of: sheets.length, imageUrl })
          : createElement(SlideView, { deck, slide: page.slide, number: page.number, count, step: page.step, mode: "export", imageUrl }),
      size,
      scale,
    );
    // A PDF with a slide missing would not be noticed until it was shown, so no file is made.
    if (!bytes) throw new Error(`${handout ? `Page ${i + 1}` : `Slide ${page?.number ?? i + 1}`} could not be drawn. Use Print… and “Save as PDF” instead.`);
    weigh(bytes.length);
    const found = await words(html, size.w, size.h);
    const scaled = <T extends { x: number; y: number; w: number; h: number }>(box: T): T => ({ ...box, x: box.x * points, y: box.y * points, w: box.w * points, h: box.h * points });
    made.push({ jpeg: bytes, ...pixels, words: found.words.map(scaled), links: linksOf(found.links, pageOfSlide).map(scaled) });
    job.progress?.({ doing: DRAWING, done: i + 1, total: sheets.length });
  }
  job.signal?.throwIfAborted();
  await writing?.();
  const seen = new Set<string>();
  const bookmarks = pages.flatMap(({ slide, number }) => {
    const page = pageOfSlide.get(slide.id);
    if (page === undefined || seen.has(slide.id)) return [];
    seen.add(slide.id);
    return [{ title: `${number}. ${slideTitle(slide)}`, page }];
  });
  return { bytes: pdfOf(made, size.w * points, size.h * points, { title: deck.title, language: deckLanguage(deck) ?? languageOf(textOf(deck)), bookmarks }), warnings: drawer.warnings };
}
