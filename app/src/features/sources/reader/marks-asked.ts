// Which PDFs' marks from other apps need no offer: "Not now" was said, or
// there are none. Kept in this browser by the file itself, so a PDF marked
// again elsewhere is looked at again. The newest 300 are kept.

import type { PDFDocumentProxy } from "pdfjs-dist";

const KEY = "kasten.pdfMarksAsked";
const MOST = 300;

function all(): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** What stands for a PDF's file: its own marks of identity, and its size, which another app's changes give it too. */
export async function fileKey(doc: PDFDocumentProxy): Promise<string> {
  const { length } = await doc.getDownloadInfo();
  return [...doc.fingerprints.map((f) => f ?? ""), length].join(".");
}

export const wasAsked = (key: string): boolean => all().includes(key);

export function keepAsked(key: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...all().filter((k) => k !== key).slice(-(MOST - 1)), key]));
  } catch {
    // Storage full or blocked: it is offered again next time.
  }
}
