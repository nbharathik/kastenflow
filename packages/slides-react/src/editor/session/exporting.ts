// What leaves the editor: the deck as a file. The bytes are made by the
// WebAssembly engine; the pictures a deck names are read from the host. An
// export that can take a while tells its `job` how far it is and ends when
// that is cancelled; one whose file would be too large says so in words.

import { type Deck, DeckEngine, type ExportOptions, type ExportWarning, type Slide, picturePaths } from "@kasten-slides/wasm";

import { type ExportJob, drawn, eachOf, roomFor } from "../../export/job.ts";
import { mathPictures } from "../../export/math-png.ts";
import { PageReader, elementLinks, type PageText } from "../../export/page-text.ts";
import { type SlidePage, pdfOf } from "../../export/pdf.ts";
import { DEFAULT_PNG, type PngOptions, slidePictures } from "../../export/png.ts";
import { posterPaths } from "../../export/posters.ts";
import { DEFAULT_PRINT, type PrintOptions, mountPrintLayout, printDeck } from "../../export/print.tsx";
import { pixelsOf, rasterizeJpeg } from "../../export/raster.ts";
import { officePictures, svgTwins } from "../../export/svg-twins.ts";
import { zipStored } from "../../export/zip.ts";
import { deckLanguage } from "../../languages.ts";
import { readingOrderOf } from "../access/reading-order.ts";
import { slideTitle } from "../dialogs/slide-title.ts";
import type { DeliveredFile } from "../host.ts";
import type { EditorSession } from "./session.ts";

export interface Exported {
  file: DeliveredFile;
  /** What could not be written exactly, in words for a person. */
  warnings: ExportWarning[];
}

const TOO_LARGE = {
  pptx: "The pictures in this deck are too large for one PowerPoint file: together they are over 512 MB. Make the largest ones smaller and try again.",
  png: "The pictures of these slides are too large for one file: together they are over 512 MB. Choose a smaller size, or save fewer slides at a time.",
  pdf: "This deck is too large for one PDF: its pages are over 512 MB together. Use Print… and “Save as PDF” instead.",
} as const;

const NO_MEMORY = "There was not enough memory to write this file. Make the largest pictures in the deck smaller and try again.";

/** What `slideTitle` says of a slide without words. */
const UNTITLED = "Untitled slide";

const DRAWING = "Drawing the slides";

/** How sharp a page of a PDF is: pixels to a unit of the slide. */
const PDF_SCALE = 3;

const NO_WORDS = "The words of some slides could not be read, so their pages are pictures only.";

/** Which slides of a deck go into a file, and what of them. */
export interface SlidesChoice {
  /** `current`: the slide being edited, even if it is hidden. */
  scope?: PngOptions["scope"] | undefined;
}

export interface PdfChoice extends SlidesChoice {
  steps: PngOptions["steps"];
}

export interface PptxChoice extends SlidesChoice {
  steps?: ExportOptions["steps"] | undefined;
  notes?: boolean | undefined;
}

export interface PageChoice extends SlidesChoice {
  notes?: boolean | undefined;
}

const told = (warnings: readonly string[]): ExportWarning[] => warnings.map((message) => ({ slide: null, element: null, message }));

/** Says that the last part has begun, the one that holds the window until it is done, and lets that be drawn first. */
async function writing({ signal, progress }: ExportJob): Promise<void> {
  progress?.({ doing: "Writing the file", done: 0, total: 0 });
  await drawn();
  signal?.throwIfAborted();
}

/** A name for a file from a deck's title: no characters a file system refuses. */
export function fileNameOf(title: string, extension: string): string {
  const printable = [...title].map((c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");
  const clean = printable.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return `${clean.slice(0, 80).trim() || "Untitled deck"}.${extension}`;
}

/** What a file of this deck is called: of one slide of it, with the slide's number. */
function titleOf(deck: Deck, only: string | undefined): string {
  if (only === undefined) return deck.title;
  const number = deck.slides.filter((slide) => !slide.hidden || slide.id === only).findIndex((slide) => slide.id === only) + 1;
  return `${deck.title} - slide ${number}`;
}

/** The deck with one of its slides alone, shown even if it is hidden. */
const alone = (deck: Deck, only: string): Deck => ({ ...deck, slides: deck.slides.filter((slide) => slide.id === only).map((slide) => ({ ...slide, hidden: false, backup: false })) });

export class Exports {
  constructor(private readonly s: EditorSession) {}

  /** Pictures of the deck's formulas, put in `found` under the names the exporter gives them. One the browser cannot draw is left out, and is written as its LaTeX. */
  private async formulas(deck: Deck, found: Map<string, Uint8Array>, job: ExportJob): Promise<void> {
    try {
      for (const [name, bytes] of await mathPictures(deck, { job })) found.set(name, bytes);
    } catch {
      // A formula that cannot be drawn is text in the file; a job that was cancelled ends here.
      job.signal?.throwIfAborted();
    }
  }

  /** One picture from the host: its bytes, or undefined when it has none by that name or cannot read it. */
  private readonly read = async (path: string): Promise<Uint8Array | undefined> => {
    const { host } = this.s;
    try {
      if (host.readImage) return (await host.readImage(path)) ?? undefined;
      const url = host.imageUrl(path);
      if (!url) return undefined;
      const response = await fetch(url);
      return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
    } catch {
      // A picture that cannot be read is a grey box in the file, and a warning.
      return undefined;
    }
  };

  /** The pictures a PowerPoint file needs, which it holds all at once: those the deck names (an SVG with the PNG beside it that the file needs), and its formulas drawn. */
  private async pictures(deck: Deck, job: ExportJob): Promise<Map<string, Uint8Array>> {
    const found = new Map<string, Uint8Array>();
    const weigh = roomFor(TOO_LARGE.pptx);
    const paths = [...new Set([...picturePaths(deck), ...posterPaths(deck)])];
    await eachOf(paths, "Reading the pictures", async (path) => {
      const bytes = await this.read(path);
      if (!bytes) return;
      weigh(bytes.length);
      found.set(path, bytes);
    }, job);
    await officePictures(found, undefined, job);
    await svgTwins(found, this.read, undefined, job);
    await this.formulas(deck, found, job);
    return found;
  }

  /** The deck as an editable PowerPoint file. It is made to the end though the deck is closed while its pictures are read. */
  pptx({ scope, steps, notes }: PptxChoice = {}, job: ExportJob = {}): Promise<Exported> {
    const only = scope === "current" ? this.s.slide.id : undefined;
    const options = { ...(steps ? { steps } : {}), ...(notes === undefined ? {} : { notes }), ...(only ? { only } : {}) };
    return this.s.whileWorking(this.office(options, job));
  }

  private async office(options: ExportOptions, job: ExportJob): Promise<Exported> {
    // The deck as it is now, in an engine of its own: what is changed while its pictures are read does not come in by half, and if the
    // memory runs out on the way, that engine is lost and not the one the deck is edited with.
    const engine = DeckEngine.open(this.s.core.save());
    try {
      const { deck } = engine;
      const pictures = await this.pictures(options.only ? { ...deck, slides: deck.slides.filter((slide) => slide.id === options.only) } : deck, job);
      await writing(job);
      const { bytes, warnings } = engine.exportPptx(pictures, options);
      return { file: { name: fileNameOf(titleOf(deck, options.only), "pptx"), bytes, type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }, warnings };
    } catch (error) {
      throw error instanceof WebAssembly.RuntimeError ? new Error(NO_MEMORY) : error;
    } finally {
      try {
        engine.dispose();
      } catch {
        // One that ran out of memory in the middle of its work cannot be let go of. What went wrong is said above.
      }
    }
  }

  /** Slides as PNG pictures: one file when there is one picture, else a zip file of them. */
  async png(options: PngOptions = DEFAULT_PNG, job: ExportJob = {}): Promise<Exported> {
    const { deck } = this.s;
    job.progress?.({ doing: DRAWING, done: 0, total: 0 });
    const { pictures, warnings } = await slidePictures(deck, options, {
      read: this.read,
      current: this.s.slide.id,
      signal: job.signal,
      progress: (done, total) => job.progress?.({ doing: DRAWING, done, total }),
      weigh: roomFor(TOO_LARGE.png),
    });
    const [only] = pictures;
    if (pictures.length === 1 && only) {
      return { file: { name: fileNameOf(titleOf(deck, options.scope === "current" ? this.s.slide.id : undefined), "png"), bytes: only.bytes, type: "image/png" }, warnings: told(warnings) };
    }
    await writing(job);
    return { file: { name: fileNameOf(deck.title, "zip"), bytes: zipStored(pictures), type: "application/zip" }, warnings: told(warnings) };
  }

  /**
   * The deck as a PDF: one slide to a page, edge to edge, hidden slides left out. The words, links and titles of the slides are in it
   * over their drawing, read from each slide as it is drawn.
   */
  async pdf({ steps, scope = "all" }: PdfChoice = { steps: "final" }, job: ExportJob = {}): Promise<Exported> {
    const { deck } = this.s;
    const { w, h } = deck.size;
    const current = this.s.slide.id;
    const reader = new PageReader();
    const read: Pick<SlidePage, "slide" | "title" | "text">[] = [];
    let unread = false;
    const also = async ({ slide, number }: { slide: Slide; number: number }, html: string, css: string): Promise<void> => {
      let text: PageText | null = null;
      try {
        const order = readingOrderOf(slide, deck.theme).map((element) => element.id);
        text = await reader.read({ html, css, width: w, height: h, order, links: elementLinks(slide) });
      } catch {
        // The page is worth having without its words; the person is told below.
      }
      unread ||= text === null;
      const title = slide.access?.title || slideTitle(slide);
      read.push({ slide: slide.id, title: title === UNTITLED ? `Slide ${number}` : title, text });
      // A deck of a hundred slides leaves the window time to draw between one and the next.
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    job.progress?.({ doing: DRAWING, done: 0, total: 0 });
    try {
      const { pictures, warnings } = await slidePictures(deck, { scope, scale: PDF_SCALE, steps }, {
        read: this.read,
        current,
        raster: rasterizeJpeg,
        also,
        signal: job.signal,
        progress: (done, total) => job.progress?.({ doing: DRAWING, done, total }),
        weigh: roomFor(TOO_LARGE.pdf),
        // A PDF with a slide missing would not be noticed until it was shown, so no file is made.
        missing: ({ number }) => `Slide ${number} could not be drawn. Use Print… and “Save as PDF” instead.`,
      });
      await writing(job);
      const pixels = pixelsOf(w, h, PDF_SCALE) ?? { w, h };
      const pages = pictures.map(({ bytes }, i) => ({ jpeg: bytes, ...pixels, ...read[i] }));
      const about = { title: deck.title, lang: deckLanguage(deck), ...(scope === "all" ? { sections: deck.sections } : {}) };
      const bytes = await pdfOf(pages, w, h, about, deck.slides.map((slide) => slide.id));
      const file = { name: fileNameOf(titleOf(deck, scope === "current" ? current : undefined), "pdf"), bytes, type: "application/pdf" };
      return { file, warnings: told(unread ? [...warnings, NO_WORDS] : warnings) };
    } finally {
      reader.close();
    }
  }

  /** The pictures of the deck as the printout asks for them. */
  private imageUrl = (path: string): string | undefined => this.s.host.imageUrl(path);

  /** Opens the print dialog on the deck ("Save as PDF" is a destination there). */
  print(options: PrintOptions = DEFAULT_PRINT): Promise<void> {
    return printDeck(this.s.deck, this.imageUrl, options);
  }

  /** The printout in the page, without printing it (for checks); the returned function takes it out. */
  mountPrint(options: PrintOptions = DEFAULT_PRINT): Promise<() => void> {
    return mountPrintLayout(this.s.deck, this.imageUrl, options);
  }

  /** The deck as one web page that shows it offline. It is loaded when first wanted: it carries reveal.js. */
  async html({ notes, scope }: PageChoice = {}, job: ExportJob = {}): Promise<Exported> {
    const { deck, host } = this.s;
    const only = scope === "current" ? this.s.slide.id : undefined;
    const { exportHtml } = await import("../../export/html.ts");
    return exportHtml(deck, host, { name: fileNameOf(titleOf(deck, only), "html"), notes: notes === true, only }, job);
  }

  /** The deck as a Markdown outline, with the speaker notes unless they are to stay out. */
  markdown({ notes = true, scope }: PageChoice = {}): Exported {
    const { deck, core } = this.s;
    const only = scope === "current" ? this.s.slide.id : undefined;
    const bytes = new TextEncoder().encode(notes && !only ? core.outline() : outlineOf(only ? alone(deck, only) : deck, notes));
    return { file: { name: fileNameOf(titleOf(deck, only), "md"), bytes, type: "text/markdown" }, warnings: [] };
  }
}

/** The outline of a deck that is not the one being edited, or not all of it. */
function outlineOf(deck: Deck, notes: boolean): string {
  const engine = DeckEngine.open(JSON.stringify(notes ? deck : { ...deck, slides: deck.slides.map((slide) => ({ ...slide, notes: "" })) }));
  try {
    return engine.outline();
  } finally {
    engine.dispose();
  }
}
