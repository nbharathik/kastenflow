// Highlights made before line ends had a space ("the dev vault.AbstractNotes
// are…") are read again when their PDF opens: the same words are looked up on
// the page, where the highlight's boxes are, and taken with their spaces and
// joined as they should be. Only quotes in which nothing but spaces and
// hyphens differs are corrected, all in one change; colours, comments and
// cards stay as they are. It is quiet: nothing on the page moves.

import type { PDFDocumentProxy } from "pdfjs-dist";

import type { Highlight, PdfRect } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { idle } from "../pdf/idle";
import { readWords, rectsOf, type PageWords } from "../pdf/words";
import { isComing, useSources } from "../store";

/** Spaces, and hyphens of every kind: what a line's end adds or takes away. */
const LOOSE = /[\s\-\u2010\u2011\u00ad]/;

const bare = (text: string) => [...text].filter((c) => !LOOSE.test(c)).join("");

const shared = (a: PdfRect, b: PdfRect) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** The quote as the page has it: the stretch with the same letters that lies under the boxes. Null when it is not there. */
export function quoteOnPage(words: PageWords, quote: string, rects: readonly PdfRect[]): string | null {
  const wanted = bare(quote);
  if (!wanted) return null;
  let letters = "";
  const at: number[] = [];
  for (let i = 0; i < words.text.length; i++) {
    if (LOOSE.test(words.text[i]!)) continue;
    letters += words.text[i];
    at.push(i);
  }
  let best: { text: string; covers: number } | null = null;
  let many = 0;
  for (let i = letters.indexOf(wanted); i >= 0; i = letters.indexOf(wanted, i + 1)) {
    const [from, to] = [at[i]!, at[i + wanted.length - 1]! + 1];
    const covers = rectsOf(words, from, to).reduce((sum, a) => sum + rects.reduce((n, b) => n + shared(a, b), 0), 0);
    many++;
    if (!best || covers > best.covers) best = { text: words.text.slice(from, to), covers };
  }
  // The same words more than once, and none of them under the boxes: nobody can say which was meant.
  return best && (best.covers > 0 || many === 1) ? best.text : null;
}

/** Whether a quote can have lost a line's end: it runs over lines, or has a sign or a capital where a space would be. */
const suspect = (h: Highlight) => h.rects.length > 1 || /[.,;:!?)][\p{L}]|\p{Ll}\p{Lu}/u.test(h.text);

/** Sent at once: the vault takes no more in one change. */
const MOST = 5000;

export async function rereadHighlights(doc: PDFDocumentProxy, source: string): Promise<void> {
  const { client } = useWorkspace.getState();
  const highlights = (useSources.getState().highlights[source] ?? []).filter((h) => !isComing(h.id) && suspect(h));
  if (!client || highlights.length === 0) return;
  const pages = new Map<number, Highlight[]>();
  for (const h of highlights) pages.set(h.page, [...(pages.get(h.page) ?? []), h]);
  const texts: { id: string; text: string }[] = [];
  try {
    for (const [page, there] of pages) {
      await idle();
      if (page < 1 || page > doc.numPages) continue;
      const words = await readWords(doc, page);
      for (const h of there) {
        const text = quoteOnPage(words, h.text, h.rects);
        if (text && text !== h.text && texts.length < MOST) texts.push({ id: h.id, text });
      }
    }
    if (texts.length === 0 || useWorkspace.getState().client !== client) return;
    const now = new Map((await client.rereadHighlights(source, texts)).map((h) => [h.id, h.text]));
    useSources.setState((s) => ({ highlights: { ...s.highlights, [source]: (s.highlights[source] ?? []).map((h) => ({ ...h, text: now.get(h.id) ?? h.text })) } }));
  } catch {
    // Nobody asked for it, and nothing is lost: the quotes stay as they were, and are looked at again when the PDF is next opened.
  }
}
