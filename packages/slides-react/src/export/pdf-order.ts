// The parts of a page in the order they are read: the slide's own reading order where the page is one slide, else as they lie. A title the
// slide keeps without drawing it is said first.

import type { Deck, Slide } from "@kasten-slides/wasm";

import { readingOrderOf } from "../editor/access/reading-order.ts";
import type { PdfPart, PdfWord } from "./pdf.ts";
import type { PageWords } from "./pdf-words.ts";

export function inReadingOrder({ words, parts }: Pick<PageWords, "words" | "parts">, deck: Deck, slide: Slide | undefined): { words: PdfWord[]; parts: PdfPart[] } {
  const place = new Map(slide ? readingOrderOf(slide, deck.theme).map((element, i) => [element.id, i] as const) : []);
  const order = parts.map((_, i) => i).sort((a, b) => (place.get(parts[a]!.el) ?? parts.length) - (place.get(parts[b]!.el) ?? parts.length) || a - b);
  const title = slide?.access?.title?.trim();
  const unseen: PdfPart[] = title && !parts.some((part) => part.role === "H1") ? [{ role: "H1", alt: title }] : [];
  const now = new Map(order.map((was, i) => [was, i + unseen.length] as const));
  return {
    parts: [...unseen, ...order.map((i) => ({ role: parts[i]!.role, ...(parts[i]!.alt ? { alt: parts[i]!.alt } : {}) }))],
    // One whose part said nothing after all is none's.
    words: words.map(({ part, ...word }) => (part !== undefined && now.has(part) ? { ...word, part: now.get(part)! } : word)),
  };
}
