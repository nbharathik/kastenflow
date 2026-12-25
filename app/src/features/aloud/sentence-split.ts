// Cuts text into the sentences that are read one by one. A voice stops by
// itself after some fifteen seconds in Chromium, so a very long sentence is
// cut again at a comma or a space.

/** A part of a text, as places in it. */
export interface Span {
  from: number;
  to: number;
}

/** The most characters said in one go: well under fifteen seconds at the usual speed. */
export const LONGEST = 200;

/** Ends in a full stop that ends no sentence: a title, "e.g.", "Fig.", or a single letter ("J.", "z. B."). */
const GOES_ON = /(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|Prof|St|vs|cf|Fig|Eq|No|Nr|Vol|pp?|approx|ca|e\.\s?g|i\.\s?e|z\.\s?B|d\.\s?h|u\.\s?a|bzw|usw|vgl|\p{L})\.\s*$/u;

/** Where a text longer than `LONGEST` is cut: after the last clause that fits, else after the last word that does. */
function cutAt(text: string): number {
  const part = text.slice(0, LONGEST);
  const clause = Math.max(...[", ", "; ", ": ", ") ", "، ", "，", "、", "；"].map((mark) => (part.lastIndexOf(mark) < 0 ? -1 : part.lastIndexOf(mark) + mark.length)));
  if (clause > LONGEST / 3) return clause;
  const space = part.lastIndexOf(" ");
  if (space > 0) return space + 1;
  // No word ends here (a very long address): never between the halves of one character.
  return /[\uD800-\uDBFF]$/.test(part) ? LONGEST - 1 : LONGEST;
}

const segmenters = new Map<string, Intl.Segmenter | null>();

function segmenter(lang: string): Intl.Segmenter | null {
  const known = segmenters.get(lang);
  if (known !== undefined) return known;
  let made: Intl.Segmenter | null;
  try {
    made = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(lang, { granularity: "sentence" }) : null;
  } catch {
    // Not a language it knows: the usual rules do.
    made = new Intl.Segmenter(undefined, { granularity: "sentence" });
  }
  segmenters.set(lang, made);
  return made;
}

function rough(text: string, lang: string): Span[] {
  const cutter = segmenter(lang);
  // An older web view has no segmenter: a mark that ends a sentence, and a space.
  const parts = cutter ? [...cutter.segment(text)].map((s) => s.segment) : (text.match(/[^.!?…]+(?:[.!?…]+["'”’)]*(?:\s+|$)|$)|[.!?…]+\s*/g) ?? []);
  const out: Span[] = [];
  let at = 0;
  for (const part of parts) {
    const last = out.at(-1);
    if (last && GOES_ON.test(text.slice(last.from, last.to))) last.to = at + part.length;
    else out.push({ from: at, to: at + part.length });
    at += part.length;
  }
  return out;
}

/** The sentences of `text`, without the space around them; a part with no letter or digit is left out. */
export function sentencesIn(text: string, lang: string): Span[] {
  const out: Span[] = [];
  const add = (from: number, to: number) => {
    const words = text.slice(from, to);
    if (!/[\p{L}\p{N}]/u.test(words)) return;
    const start = from + words.length - words.trimStart().length;
    out.push({ from: start, to: start + words.trim().length });
  };
  for (const { from, to } of rough(text, lang)) {
    let at = from;
    while (to - at > LONGEST) {
      const cut = at + cutAt(text.slice(at, to));
      add(at, cut);
      at = cut;
    }
    add(at, to);
  }
  return out;
}

/** `text` as it is said: a bare web address by its site. */
export function spoken(text: string): string {
  return text.replace(/https?:\/\/(?:www\.)?([^\s/?#)]+)[^\s)]*/gi, "$1").replace(/\s+/g, " ").trim();
}
