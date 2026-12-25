// What leaves the editor: the deck as a file. The bytes are made by the
// WebAssembly engine; the pictures a deck names are read from the host. An
// export that can take a while tells its `job` how far it is and ends when
// that is cancelled; one whose file would be too large says so in words.

import { type Deck, DeckEngine, type ExportOptions, type ExportWarning, picturePaths } from "@kasten-slides/wasm";

import { decidedDeck } from "../../animation/undecided.ts";
import { hasAnimations } from "../../animation/use.ts";
import type { AnimationsAs } from "../../export/animation-pictures.ts";
import type { PicturedDeck, StudioTools } from "../../export/animation-studio.ts";
import { type ExportJob, drawn, eachOf, roomFor } from "../../export/job.ts";
import { mathPictures } from "../../export/math-png.ts";
import { DRAWING, deckPdf } from "../../export/pdf-pages.ts";
import { safeAddresses } from "../../export/photos.ts";
import { DEFAULT_PNG, type PngOptions, dataUrlOf, slidePictures } from "../../export/png.ts";
import { posterPaths } from "../../export/posters.ts";
import { DEFAULT_PRINT, type PrintOptions, isHandout, mountPrintLayout, printDeck } from "../../export/print.tsx";
import { handedOn } from "../../export/stills.ts";
import { officePictures, svgTwins } from "../../export/svg-twins.ts";
import { zipStored } from "../../export/zip.ts";
import { formatDate } from "../../render/footer.ts";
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
} as const;

const NO_MEMORY = "There was not enough memory to write this file. Make the largest pictures in the deck smaller and try again.";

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

  /** The deck with its living animations as pictures of them, or films. What makes those is loaded with the first deck that has one. */
  private async pictured(whole: Deck, as: AnimationsAs, job: ExportJob, how: Pick<StudioTools, "png" | "shown"> = {}): Promise<PicturedDeck> {
    // An animation that still waits beside what it was made of is not in a file: the original is.
    const deck = decidedDeck(whole);
    if (!hasAnimations(deck.slides)) return { deck, pictures: new Map(), warnings: [] };
    const { withAnimationPictures } = await import("../../export/animation-studio.ts");
    return withAnimationPictures(deck, as, { animations: this.s.host.animations, read: this.read, ...how }, job);
  }

  /** The pictures a PowerPoint file needs, which it holds all at once: those the deck names (an SVG with the PNG beside it that the file needs), its formulas drawn, and `made`: those of its animations. */
  private async pictures(deck: Deck, made: ReadonlyMap<string, Uint8Array>, job: ExportJob): Promise<Map<string, Uint8Array>> {
    const found = new Map<string, Uint8Array>();
    const weigh = roomFor(TOO_LARGE.pptx);
    for (const bytes of made.values()) weigh(bytes.length);
    const paths = [...new Set([...picturePaths(deck), ...posterPaths(deck)])].filter((path) => !made.has(path));
    await eachOf(paths, "Reading the pictures", async (path) => {
      const bytes = await this.read(path);
      if (!bytes) return;
      weigh(bytes.length);
      try {
        found.set(path, handedOn(path, bytes));
      } catch {
        // An animation that cannot be read is a grey box in the file, and a warning.
      }
    }, job);
    await officePictures(found, undefined, job);
    for (const [path, bytes] of made) found.set(path, bytes);
    await svgTwins(found, this.read, undefined, job);
    await this.formulas(deck, found, job);
    return found;
  }

  /**
   * The deck as an editable PowerPoint file. It is made to the end though the deck is closed while its pictures are read. `animations` says
   * what its living animations become: their picture when left out.
   */
  pptx({ scope, ...options }: ExportOptions & { animations?: AnimationsAs; scope?: PngOptions["scope"] } = {}, job: ExportJob = {}): Promise<Exported> {
    // Which slide is open is asked now: another may be by the time the pictures are read.
    return this.s.whileWorking(this.office(scope === "current" ? { ...options, only: this.s.slide.id } : options, job));
  }

  private async office({ animations = "still", ...options }: ExportOptions & { animations?: AnimationsAs }, job: ExportJob): Promise<Exported> {
    // The deck as it is now, in an engine of its own: what is changed while its pictures are read does not come in by half, and if the
    // memory runs out on the way, that engine is lost and not the one the deck is edited with.
    let engine = DeckEngine.open(this.s.core.save());
    try {
      const pictured = await this.pictured(engine.deck, animations, job, { png: true });
      if (pictured.deck !== engine.deck) {
        const text = JSON.stringify(pictured.deck);
        engine.dispose();
        engine = DeckEngine.open(text);
      }
      const pictures = await this.pictures(engine.deck, pictured.pictures, job);
      await writing(job);
      const written = engine.exportPptx(pictures, { today: formatDate("yyyy-MM-dd", new Date()), ...options });
      const { bytes } = written;
      const warnings = [...pictured.warnings, ...written.warnings];
      return { file: { name: fileNameOf(engine.deck.title, "pptx"), bytes, type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }, warnings };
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

  /** The deck as its slides are drawn into a file: with its animations as pictures of them (each step's when the steps are asked for), and how to read those. */
  private async drawable({ steps }: Pick<PngOptions, "steps">, job: ExportJob = {}, shown: StudioTools["shown"] = (slide) => !slide.hidden): Promise<{ deck: Deck; read: Exports["read"]; notes: ExportWarning[] }> {
    const { deck, pictures, warnings } = await this.pictured(this.s.deck, steps === "each" ? "steps" : "still", job, { shown });
    return { deck, read: async (path) => pictures.get(path) ?? this.read(path), notes: warnings };
  }

  /** Slides as PNG pictures: one file when there is one picture, else a zip file of them. */
  async png(options: PngOptions = DEFAULT_PNG, job: ExportJob = {}): Promise<Exported> {
    const current = this.s.slide.id;
    const { deck, read, notes } = await this.drawable(options, job, options.scope === "current" ? (slide) => slide.id === current : undefined);
    job.progress?.({ doing: DRAWING, done: 0, total: 0 });
    const { pictures, warnings: missed } = await slidePictures(deck, options, {
      read,
      current,
      signal: job.signal,
      progress: (done, total) => job.progress?.({ doing: DRAWING, done, total }),
      weigh: roomFor(TOO_LARGE.png),
    });
    const warnings = [...notes, ...told(missed)];
    const [only] = pictures;
    if (pictures.length === 1 && only) {
      const title = options.scope === "current" ? `${deck.title} - slide ${only.number}` : deck.title;
      return { file: { name: fileNameOf(title, "png"), bytes: only.bytes, type: "image/png" }, warnings };
    }
    await writing(job);
    return { file: { name: fileNameOf(deck.title, "zip"), bytes: zipStored(pictures), type: "application/zip" }, warnings };
  }

  /** The deck as a PDF, hidden slides left out: one slide to a page, edge to edge, or as handouts. */
  async pdf(options: PrintOptions = DEFAULT_PRINT, job: ExportJob = {}): Promise<Exported> {
    const { deck, read, notes } = await this.drawable(options, job);
    job.progress?.({ doing: DRAWING, done: 0, total: 0 });
    const { bytes, warnings } = await deckPdf(deck, options, { read }, job, () => writing(job));
    const title = isHandout(options) ? `${deck.title} - handout` : deck.title;
    return { file: { name: fileNameOf(title, "pdf"), bytes, type: "application/pdf" }, warnings: [...notes, ...told(warnings)] };
  }

  /** The deck as it is printed, and the addresses of its pictures. */
  private async printable(options: PrintOptions): Promise<{ deck: Deck; imageUrl: (path: string) => string | undefined; release(): void }> {
    const { host } = this.s;
    const { deck, pictures, warnings } = await this.pictured(this.s.deck, options.steps === "each" ? "steps" : "still", {}, { shown: (slide) => !slide.hidden });
    const made = new Map([...pictures].map(([path, bytes]) => [path, dataUrlOf(path, bytes)]));
    const safe = await safeAddresses(deck, (path) => made.get(path) ?? host.imageUrl(path), async (path) => pictures.get(path) ?? this.read(path));
    for (const { message } of [...warnings, ...safe.warnings]) host.notify?.(message);
    return safe;
  }

  /** Opens the print dialog on the deck ("Save as PDF" is a destination there). */
  async print(options: PrintOptions = DEFAULT_PRINT): Promise<void> {
    const { deck, imageUrl, release } = await this.printable(options);
    try {
      await printDeck(deck, imageUrl, options);
    } finally {
      release();
    }
  }

  /** The printout in the page, without printing it (for checks); the returned function takes it out. */
  async mountPrint(options: PrintOptions = DEFAULT_PRINT): Promise<() => void> {
    const { deck, imageUrl, release } = await this.printable(options);
    const remove = await mountPrintLayout(deck, imageUrl, options);
    return () => {
      remove();
      release();
    };
  }

  /** The deck as one web page that shows it offline. It is loaded when first wanted: it carries reveal.js. */
  async html(options: { notes?: boolean; voice?: boolean; cutCropped?: boolean } = {}, job: ExportJob = {}): Promise<Exported> {
    const { host } = this.s;
    const deck = decidedDeck(this.s.deck);
    const { exportHtml } = await import("../../export/html.ts");
    return exportHtml(deck, host, { name: fileNameOf(deck.title, "html"), notes: options.notes === true, cutCropped: options.cutCropped !== false, ...(options.voice !== false && host.voice ? { voice: host.voice } : {}) }, job);
  }

  /** The deck as a Markdown outline. */
  markdown(): Exported {
    const bytes = new TextEncoder().encode(this.s.core.outline());
    return { file: { name: fileNameOf(this.s.deck.title, "md"), bytes, type: "text/markdown" }, warnings: [] };
  }
}
