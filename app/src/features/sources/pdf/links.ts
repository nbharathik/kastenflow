// The links a PDF brings with it: to another place in it (its contents, a
// citation, a footnote) or to an address on the web. Anything else a PDF can
// ask for, such as running a script or opening a file, is left alone.

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

import type { PdfRect } from "../../../lib/vault/types";

export type PdfLink = { rect: PdfRect; url: string } | { rect: PdfRect; dest: unknown };

/** A place in a PDF: the page from 1, and how far up it in points when the link says. */
export interface PdfPlace {
  page: number;
  y?: number;
}

const WEB = /^(https?:\/\/|mailto:)/i;

/** A page's links; none when they cannot be read. */
export async function linksOf(page: PDFPageProxy): Promise<PdfLink[]> {
  try {
    const found = (await page.getAnnotations({ intent: "display" })) as { subtype?: string; rect?: number[]; url?: string; dest?: unknown }[];
    return found.flatMap((a): PdfLink[] => {
      if (a.subtype !== "Link" || a.rect?.length !== 4) return [];
      const [x1, y1, x2, y2] = a.rect as PdfRect;
      const rect: PdfRect = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
      if (a.url && WEB.test(a.url)) return [{ rect, url: a.url }];
      return a.dest ? [{ rect, dest: a.dest }] : [];
    });
  } catch {
    // The page reads as well without them.
    return [];
  }
}

/** Where a destination leads; null when it leads nowhere. */
export async function placeOf(doc: PDFDocumentProxy, dest: unknown): Promise<PdfPlace | null> {
  try {
    const explicit = typeof dest === "string" ? await doc.getDestination(dest) : (dest as unknown[] | null);
    if (!Array.isArray(explicit)) return null;
    const [ref, how, ...numbers] = explicit as [unknown, { name?: string } | undefined, ...unknown[]];
    const page = typeof ref === "number" ? ref + 1 : ref && typeof ref === "object" ? (await doc.getPageIndex(ref as never)) + 1 : null;
    if (page === null) return null;
    // XYZ is left, top, zoom; FitH and FitBH are the top alone; FitR is left, bottom, right, top.
    const y = how?.name === "XYZ" ? numbers[1] : how?.name === "FitH" || how?.name === "FitBH" ? numbers[0] : how?.name === "FitR" ? numbers[3] : null;
    return { page, ...(typeof y === "number" ? { y } : {}) };
  } catch {
    // A link to something that is not in the file goes nowhere.
    return null;
  }
}
