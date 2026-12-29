// A PDF as a deck: a slide for each page, which shows the page as a picture. The words on it are not taken apart. The pages are drawn by
// the reader's pdf.js, the first few small for the preview and all of them sharp when the deck is made, one at a time.

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import type { PDFDocumentProxy } from "pdfjs-dist";

import { MAX_PDF_BYTES } from "../../lib/vault/assets";
import type { VaultClient } from "../../lib/vault/types";
import { openPdf } from "../sources/pdf/load";
import { domSurface, type MakeSurface } from "../sources/reader/clip/crop";
import { titleFor } from "./import-deck";
import { FIRST, type ReadDeck } from "./read-files";

/** Pages taken from one file. */
export const MOST_PAGES = 300;
/** The longer side of a page's picture in pixels: sharp on a large screen, and a small one for the preview. */
const SHARP = 2400;
const SMALL = 480;
/** The longer side of the slides, in slide units. */
const SLIDE = 960;

export interface Size {
  w: number;
  h: number;
}

/** A page's picture, and the shape of the page. */
export interface PagePicture extends Size {
  src: string;
}

/** The slides' size: the shape of the first page. */
export function slideSize({ w, h }: Size): Size {
  const by = SLIDE / Math.max(w, h);
  // A strip of paper is not narrower than a slide can be.
  return { w: Math.max(96, Math.round(w * by)), h: Math.max(96, Math.round(h * by)) };
}

/** The text of a deck with a slide for each page; a page of another shape than the first is shown whole, in the middle. Call `loadSlides` first. */
export function pagesDeck(title: string, pages: readonly PagePicture[]): string {
  const size = slideSize(pages[0]!);
  const engine = DeckEngine.create(title, "Light", undefined, { size });
  try {
    const first = engine.deck.slides[0]!.id;
    pages.forEach(({ src, w, h }, i) => {
      const { slide } = engine.apply("add_slide", { layout: "blank" }).output;
      const by = Math.min(size.w / w, size.h / h);
      const box = { w: w * by, h: h * by };
      engine.apply("add_elements", { slide, elements: [{ type: "image", id: `page-${i + 1}`, src, x: (size.w - box.w) / 2, y: (size.h - box.h) / 2, ...box, alt: `Page ${i + 1} of ${title}` }] });
    });
    engine.apply("delete_slides", { ids: [first] });
    return engine.save();
  } finally {
    engine.dispose();
  }
}

/** Page `number` (from 1) as a PNG whose longer side is `side` pixels. */
async function drawPage(doc: PDFDocumentProxy, number: number, side: number, makeSurface: MakeSurface): Promise<{ bytes: Uint8Array; size: Size }> {
  const page = await doc.getPage(number);
  const { width: w, height: h } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: side / Math.max(w, h) });
  const surface = makeSurface(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
  try {
    await page.render({ ...surface.target, viewport }).promise;
    return { bytes: await surface.png(), size: { w, h } };
  } finally {
    surface.release();
    page.cleanup();
  }
}

/** A deck's name takes no brackets, bars or line breaks. */
const plain = (title: string): string => title.replace(/[[\]|\n\r]/g, " ").replace(/\s+/g, " ").trim() || "Imported presentation";

export async function readPdf(file: File, makeSurface: MakeSurface = domSurface): Promise<ReadDeck> {
  if (file.size > MAX_PDF_BYTES) throw new Error(`The file is over ${MAX_PDF_BYTES / 1024 / 1024} MB.`);
  const [doc] = await Promise.all([openPdf(new Uint8Array(await file.arrayBuffer())), loadSlides()]);
  const urls = new Map<string, string>();
  const dispose = () => {
    urls.forEach((url) => URL.revokeObjectURL(url));
    void doc.loadingTask.destroy();
  };
  try {
    const title = plain(titleFor(file));
    const slides = Math.min(doc.numPages, MOST_PAGES);
    const shown: PagePicture[] = [];
    for (let n = 1; n <= Math.min(slides, FIRST); n++) {
      const { bytes, size } = await drawPage(doc, n, SMALL, makeSurface);
      const src = `assets/page-${n}.png`;
      urls.set(src, URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" })));
      shown.push({ src, ...size });
    }
    const text = pagesDeck(title, shown);
    return {
      title,
      slides,
      deck: JSON.parse(text) as ReadDeck["deck"],
      pictures: urls,
      lost: ["Each page is a picture: its words cannot be edited on the slides.", ...(doc.numPages > slides ? [`Only the first ${slides} of its ${doc.numPages} pages are taken.`] : [])],
      async keep(client: VaultClient, project, step) {
        const pages: PagePicture[] = [];
        for (let n = 1; n <= slides; n++) {
          step?.((n - 1) / slides);
          const { bytes, size } = await drawPage(doc, n, SHARP, makeSurface);
          const { path } = await client.addAsset(`${title} ${String(n).padStart(String(slides).length, "0")}.png`, bytes, { source: "file" });
          pages.push({ src: path, ...size });
        }
        return client.createDeck(title, project, pagesDeck(title, pages));
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
