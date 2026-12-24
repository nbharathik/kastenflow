// What leaves the editor: the deck as a file. The bytes are made by the
// WebAssembly engine; the pictures a deck names are read from the host.

import { type ExportOptions, type ExportWarning, picturePaths } from "@kasten-slides/wasm";

import { mathPictures } from "../../export/math-png.ts";
import { type JpegPage, jpegOf, pdfOf } from "../../export/pdf.ts";
import { DEFAULT_PNG, type PngOptions, slidePictures } from "../../export/png.ts";
import { posterPaths } from "../../export/posters.ts";
import { DEFAULT_PRINT, type PrintOptions, mountPrintLayout, printDeck } from "../../export/print.tsx";
import { officePictures, svgTwins } from "../../export/svg-twins.ts";
import { zipStored } from "../../export/zip.ts";
import type { DeliveredFile } from "../host.ts";
import type { EditorSession } from "./session.ts";

export interface Exported {
  file: DeliveredFile;
  /** What could not be written exactly, in words for a person. */
  warnings: ExportWarning[];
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
  private async formulas(found: Map<string, Uint8Array>): Promise<void> {
    try {
      for (const [name, bytes] of await mathPictures(this.s.deck)) found.set(name, bytes);
    } catch {
      // A formula that cannot be drawn is text in the file.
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

  /** Puts in `found` the pictures the deck names that the host can give. */
  private async images(found: Map<string, Uint8Array>): Promise<void> {
    await Promise.all(
      [...new Set([...picturePaths(this.s.deck), ...posterPaths(this.s.deck)])].map(async (path) => {
        const bytes = await this.read(path);
        if (bytes) found.set(path, bytes);
      }),
    );
  }

  /** The pictures a PowerPoint file needs: those the deck names (an SVG with the PNG beside it that the file needs), and its formulas drawn. */
  private async pictures(): Promise<Map<string, Uint8Array>> {
    const found = new Map<string, Uint8Array>();
    await Promise.all([this.images(found).then(() => officePictures(found)).then(() => svgTwins(found, this.read)), this.formulas(found)]);
    return found;
  }

  /** The deck as an editable PowerPoint file. It is made to the end though the deck is closed while its pictures are read. */
  pptx(options: ExportOptions = {}): Promise<Exported> {
    return this.s.whileWorking(this.office(options));
  }

  private async office(options: ExportOptions): Promise<Exported> {
    const pictures = await this.pictures();
    const { bytes, warnings } = this.s.core.exportPptx(pictures, options);
    return {
      file: { name: fileNameOf(this.s.deck.title, "pptx"), bytes, type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
      warnings,
    };
  }

  /** Slides as PNG pictures: one file when there is one picture, else a zip file of them. */
  async png(options: PngOptions = DEFAULT_PNG): Promise<Exported> {
    const images = new Map<string, Uint8Array>();
    await this.images(images);
    const { pictures, warnings } = await slidePictures(this.s.deck, options, { images, current: this.s.slide.id });
    const told = warnings.map((message) => ({ slide: null, element: null, message }));
    const [only] = pictures;
    if (pictures.length === 1 && only) {
      const title = options.scope === "current" ? `${this.s.deck.title} - slide ${only.number}` : this.s.deck.title;
      return { file: { name: fileNameOf(title, "png"), bytes: only.bytes, type: "image/png" }, warnings: told };
    }
    return { file: { name: fileNameOf(this.s.deck.title, "zip"), bytes: zipStored(pictures), type: "application/zip" }, warnings: told };
  }

  /** The deck as a PDF: one slide to a page, edge to edge, hidden slides left out. */
  async pdf(options: { steps: PngOptions["steps"] } = { steps: "final" }): Promise<Exported> {
    const images = new Map<string, Uint8Array>();
    await this.images(images);
    const { pictures, warnings } = await slidePictures(this.s.deck, { scope: "all", scale: 3, steps: options.steps }, { images, current: this.s.slide.id });
    const pages: JpegPage[] = [];
    for (const picture of pictures) {
      const page = await jpegOf(picture.bytes);
      // A PDF with a slide missing would not be noticed until it was shown, so no file is made.
      if (!page) throw new Error(`Slide ${picture.number} could not be drawn. Use Print… and “Save as PDF” instead.`);
      pages.push(page);
    }
    if (pages.length === 0) throw new Error("There are no slides to put in a PDF: every slide is hidden.");
    return {
      file: { name: fileNameOf(this.s.deck.title, "pdf"), bytes: pdfOf(pages, this.s.deck.size.w, this.s.deck.size.h), type: "application/pdf" },
      warnings: warnings.map((message) => ({ slide: null, element: null, message })),
    };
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
  async html(options: { notes?: boolean } = {}): Promise<Exported> {
    const { exportHtml } = await import("../../export/html.ts");
    return exportHtml(this.s.deck, this.s.host, { name: fileNameOf(this.s.deck.title, "html"), notes: options.notes === true });
  }

  /** The deck as a Markdown outline. */
  markdown(): Exported {
    const bytes = new TextEncoder().encode(this.s.core.outline());
    return { file: { name: fileNameOf(this.s.deck.title, "md"), bytes, type: "text/markdown" }, warnings: [] };
  }
}
