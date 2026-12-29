// How the pieces of text on a page become its words. pdf.js gives a page as
// many short pieces, in reading order, and says after which a line ends. A
// line's end is one space; a word split by a hyphen there is one word again;
// pieces that only kerning or another font keeps apart touch. Pure, and used
// both for a page read from the file and for the text layer on the screen,
// so what is selected and what is found are the same words.

/** Where a piece stands, along its line and across it, in any unit. */
export interface Place {
  /** Where its line of writing begins and ends, in the direction of writing left to right. */
  start: number;
  end: number;
  /** Where the line stands across the page: its baseline or its foot. */
  base: number;
  /** The height of its letters. */
  size: number;
  /** Which way it runs, in degrees: pieces that run differently are never on one line. */
  turn: number;
}

export interface Piece {
  str: string;
  /** A line ends after it. */
  eol: boolean;
  /** Not known where nothing is laid out; the line ends then decide alone. */
  at?: Place;
  rtl?: boolean;
}

export interface Joined {
  text: string;
  /** For each character: its piece, and its place in that piece's `str`; -1 for a space that was put in. */
  item: Int32Array;
  offset: Int32Array;
}

/** Chinese and Japanese, which is written without spaces, with its punctuation. */
export const CJK = /[\u2e80-\u2fdf\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]|[\ud840-\ud8bf][\udc00-\udfff]/;
const LIGATURE = /[\ufb00-\ufb06]/;
/** A hyphen as it is typed, as Unicode has it, or a soft one. */
const HYPHENS = "-\u2010\u00ad";
const WORD = "[\\p{L}\\p{M}\\p{N}]+";
const LEFT = new RegExp(`((?:${WORD}[-\u2010\u2011\u00ad])*)(${WORD})$`, "u");
const RIGHT = new RegExp(`^(${WORD})([-\u2010\u2011\u00ad]?)`, "u");
const COMPOUND = new RegExp(`${WORD}(?:[-\u2010\u2011\u00ad]${WORD})+`, "gu");
/** "pre- and post-war": the hyphen stands for the rest of a word. */
const HANGING = /^(and|or|und|oder)$/;

const isSpace = (c: string) => /\s/.test(c);
const isBlank = (str: string) => !/\S/.test(str);

/** Every pair of words the page writes with a hyphen inside a line. */
function compoundsOf(pieces: readonly Piece[]): Set<string> {
  const lines = pieces.map((p) => p.str + (p.eol ? "\n" : "")).join("");
  const pairs = new Set<string>();
  for (const [found] of lines.matchAll(COMPOUND)) {
    const parts = found.toLowerCase().split(/[-\u2010\u2011\u00ad]/);
    for (let i = 1; i < parts.length; i++) pairs.add(`${parts[i - 1]}-${parts[i]}`);
  }
  return pairs;
}

/** What is between two pieces that follow each other. */
export function between(a: Piece, b: Piece, eol: boolean): "line" | "space" | "none" {
  if (!a.at || !b.at) return eol ? "line" : "none";
  if (a.at.turn !== b.at.turn) return "line";
  const size = Math.max(a.at.size, b.at.size);
  const small = Math.min(a.at.size, b.at.size) || size;
  const across = Math.abs(a.at.base - b.at.base);
  let gap = b.at.start - a.at.end;
  // Written right to left, the next piece may stand on the other side.
  if (a.rtl || b.rtl) gap = Math.max(gap, a.at.start - b.at.end);
  // Another line, or back to the left on the same height: the next column.
  if (across > 0.7 * size || gap < -1.5 * size) return "line";
  // A line that is said to end, and goes on right there: a raised or lowered letter.
  if (eol) return across < 0.5 * size && gap > -0.3 * small && gap < 0.2 * small ? "none" : "line";
  // A big first letter stands a little apart from its word.
  const wide = 0.25 * (a.str.length === 1 && a.at.size > 1.8 * b.at.size ? size : small);
  return gap > wide ? "space" : "none";
}

/** What becomes of a hyphen at a line's end, with the words on either side of it. */
export function hyphenAtEnd(left: string, right: string, compounds: ReadonlySet<string>): "drop" | "keep" | "keep and space" | "not a hyphen" {
  const before = LEFT.exec(left);
  const after = RIGHT.exec(right);
  if (!before || !after) return "not a hyphen";
  const [first, second] = [before[2]!, after[1]!];
  if (HANGING.test(second)) return "keep and space";
  // Names, numbers and capitals: the hyphen is part of them.
  if (!/^\p{Ll}/u.test(second) || !/[\p{L}\p{M}]$/u.test(first)) return "keep";
  // "state-of-" and "the-art", "e-" and "mail": a line breaks such words at a hyphen they have.
  if (before[1] || after[2] || first.length === 1) return "keep";
  if (/^(self|well)$/i.test(first) && !/^(ness|ish|less)/.test(second)) return "keep";
  return compounds.has(`${first}-${second}`.toLowerCase()) ? "keep" : "drop";
}

/** What the end of one text and the start of the next become when a hyphen split a word between them, as at the end of a page: the word in
 * one, and what is left on either side. Null when no word was split. */
export function splitWord(a: string, b: string): { word: string; before: string; after: string } | null {
  const first = /\S+$/.exec(a)?.[0];
  const second = /^\S+/.exec(b)?.[0];
  if (!first || !second || !HYPHENS.includes(first[first.length - 1]!)) return null;
  const how = hyphenAtEnd(first.slice(0, -1), second, compoundsOf([{ str: `${a}\n${b}`, eol: true }]));
  if (how !== "drop" && how !== "keep") return null;
  return { word: (how === "drop" ? first.slice(0, -1) : first) + second, before: a.slice(0, -first.length).trimEnd(), after: b.slice(second.length).trimStart() };
}

/** Texts that follow each other, one a page, as one. */
export function joinPages(texts: readonly string[]): string {
  let all = "";
  for (const text of texts) {
    if (!text) continue;
    const split = splitWord(all, text);
    all = (split ? [split.before, split.word, split.after] : [all, text]).filter(Boolean).join(" ");
  }
  return all;
}

export function joinPieces(pieces: readonly Piece[]): Joined {
  const text: string[] = [];
  const item: number[] = [];
  const offset: number[] = [];
  const push = (c: string, i: number, at: number) => {
    text.push(c);
    item.push(i);
    offset.push(at);
  };
  const pop = () => {
    text.pop();
    item.pop();
    offset.pop();
  };
  const ends = () => text[text.length - 1];
  let compounds: Set<string> | null = null;

  const newLine = (next: string) => {
    if (ends() === " ") pop();
    const last = ends();
    if (last === undefined) return;
    if (HYPHENS.includes(last)) {
      // The word before it, without the hyphen; the characters are short, so a stretch is enough.
      const left = text.slice(-80, -1).join("");
      const how = hyphenAtEnd(left, next, (compounds ??= compoundsOf(pieces)));
      if (how === "drop") return pop();
      if (how === "keep") return;
    } else if (/[/—]/.test(last) && text.length > 1 && !isSpace(text[text.length - 2]!)) return;
    else if (CJK.test(text.slice(-2).join("")) && CJK.test(last + (next[0] ?? "")) && CJK.test(next.slice(0, 2))) return;
    push(" ", -1, -1);
  };

  let before = -1;
  let eol = false;
  pieces.forEach((piece, i) => {
    if (isBlank(piece.str)) {
      if (piece.str && text.length > 0 && ends() !== " ") push(" ", i, 0);
      eol ||= piece.eol;
      return;
    }
    if (before >= 0) {
      const next = piece.str.trimStart();
      const gap = between(pieces[before]!, piece, eol);
      if (gap === "line") newLine(next);
      else if (gap === "space" && ends() !== " ") push(" ", -1, -1);
    }
    for (let at = 0; at < piece.str.length; at++) {
      const c = piece.str[at]!;
      if (isSpace(c) && c !== "\ufeff") {
        if (text.length > 0 && ends() !== " ") push(" ", i, at);
      } else if (LIGATURE.test(c)) for (const letter of c.normalize("NFKC")) push(letter, i, at);
      // Marks that are not writing: controls, and spaces without a width.
      else if (c >= " " && !/[\u007f\u200b\ufeff]/.test(c)) push(c, i, at);
    }
    before = i;
    eol = piece.eol;
  });
  if (ends() === " ") pop();
  // A soft hyphen that is left was drawn inside a line: a hyphen.
  return { text: text.join("").replaceAll("\u00ad", "-"), item: Int32Array.from(item), offset: Int32Array.from(offset) };
}
