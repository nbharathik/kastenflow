// A PDF as PowerPoint makes one: every page is one slide, edge to edge, at the slide's own size, and nothing else. Each page holds a
// picture of the slide, drawn by the renderer the editor uses, so no print dialog can add a date, an address, margins or page
// numbers, or leave the colours out. Over the picture lie the slide's words, which are not seen but found, copied and read aloud, and
// its links; the file has the titles of the slides as bookmarks.

import type { Deck } from "@kasten-slides/wasm";

import type { PageLink, PageText, PageWord } from "./page-text.ts";
import { type Bookmark, PdfDocument } from "./pdf/document.ts";
import type { LinkTo, PdfPage } from "./pdf/page.ts";

/** One page's picture, as JPEG bytes and its size in pixels. */
export interface JpegPage {
  jpeg: Uint8Array;
  w: number;
  h: number;
}

/** A page of a deck: a slide, or one step of it. */
export interface SlidePage extends JpegPage {
  /** The slide's id, where links to it lead. */
  slide?: string;
  /** What the bookmark of the slide says. */
  title?: string;
  /** Null for a page that is only its picture. */
  text?: PageText | null;
}

export interface PdfAbout {
  title: string;
  lang?: string | undefined;
  /** The parts of the deck, each from the slide it starts at: the bookmarks of its slides go under it. */
  sections?: Deck["sections"];
  /** Write a file that can be read as text, for tests. */
  plain?: boolean;
}

/** Runs of words that belong together: a paragraph, a cell, a line of code. */
export function blocksOf(words: readonly PageWord[]): PageWord[][] {
  const blocks: PageWord[][] = [];
  let open = false;
  for (const word of words) {
    if (open) blocks.at(-1)?.push(word);
    else blocks.push([word]);
    open = word.then !== "block";
  }
  return blocks;
}

function targetOf({ href }: PageLink, first: ReadonlyMap<string, PdfPage>): LinkTo | null {
  if (href.startsWith("slide:")) {
    const page = first.get(href.slice("slide:".length));
    return page ? { page, y: 0 } : null;
  }
  // A page of the host opens nowhere else.
  return /^page:/i.test(href) ? null : { url: href };
}

/** Puts the words, links and pictures of a slide over its drawing. */
function lay(pdf: PdfDocument, page: PdfPage, { words, links, figures }: PageText, title: string, first: ReadonlyMap<string, PdfPage>): void {
  const slide = pdf.structure?.add("Sect") ?? null;
  const heading = title.replace(/\s+/g, "");
  let titled = false;
  for (const block of blocksOf(words)) {
    const isTitle: boolean = !titled && block.map((word) => word.text).join("") === heading;
    titled ||= isTitle;
    page.tagged(slide?.add(isTitle ? "H1" : "P") ?? null, () => page.hiddenText(block));
  }
  for (const figure of figures) page.tagged(slide?.add("Figure", figure.alt) ?? null, () => undefined);
  for (const link of links) {
    const to = targetOf(link, first);
    if (to) page.link(link, to, { words: "url" in to ? link.href : "Go to the slide", tag: slide?.add("Link") ?? null });
  }
}

/** The bookmarks: one for each slide, under the part of the deck it is in. */
function bookmarks(pages: readonly SlidePage[], made: readonly PdfPage[], sections: Deck["sections"], order: readonly string[]): Bookmark[] {
  const top: Bookmark[] = [];
  const parts = (sections ?? []).map((section) => ({ title: section.title, from: order.indexOf(section.startsAt) })).filter((part) => part.from >= 0).sort((a, b) => a.from - b.from);
  const open = new Map<number, Bookmark>();
  const seen = new Set<string>();
  pages.forEach(({ slide, title }, i) => {
    const page = made[i];
    if (!page || !slide || !title || seen.has(slide)) return;
    seen.add(slide);
    const mark: Bookmark = { title, page, y: 0 };
    const at = order.indexOf(slide);
    const part = parts.filter(({ from }) => from <= at).at(-1);
    if (!part) return void top.push(mark);
    let parent = open.get(part.from);
    if (!parent) {
      parent = { title: part.title || "Section", page, y: 0, children: [] };
      open.set(part.from, parent);
      top.push(parent);
    }
    parent.children!.push(mark);
  });
  return top;
}

/**
 * The file for these pages, each `width` x `height` points (a slide of 960 x 540 units is PowerPoint's wide page). `order` is the
 * ids of all the deck's slides, which says where its sections are.
 */
export async function pdfOf(pages: readonly SlidePage[], width: number, height: number, about: PdfAbout, order: readonly string[] = pages.flatMap((page) => page.slide ?? [])): Promise<Uint8Array> {
  const pdf = new PdfDocument({ title: about.title, lang: about.lang ?? null, plain: about.plain === true });
  const made = pages.map(() => pdf.addPage(width, height));
  // A link to a slide goes to the first of its pages.
  const first = new Map<string, PdfPage>();
  pages.forEach(({ slide }, i) => {
    if (slide && !first.has(slide)) first.set(slide, made[i]!);
  });
  for (const [i, { jpeg, w, h, text, title = "" }] of pages.entries()) {
    const page = made[i]!;
    const dict = `/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`;
    const picture = { id: await pdf.objects.stream(dict, jpeg, { pack: false }), width: w, height: h };
    page.tagged(null, () => page.picture(picture, { x: 0, y: 0, w: width, h: height }));
    if (text) lay(pdf, page, text, title, first);
    await pdf.flush(i + 1);
  }
  pdf.outline(bookmarks(pages, made, about.sections, order));
  return pdf.finish();
}
