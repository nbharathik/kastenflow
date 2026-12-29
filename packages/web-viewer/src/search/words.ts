// How a text becomes the words the index keeps: lower case, without accents,
// cut at everything that is no letter or digit. Scripts that write without
// spaces are kept as pairs of characters, so that part of a phrase is found.

const PIECES = /[\p{L}\p{N}\p{M}]+/gu;
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu;
const HAS_UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]|[\ud840-\ud87f][\udc00-\udfff]/;
/** Longer runs are keys and hashes; their start is enough to find them. */
const LONGEST = 40;

const LETTERS: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ı: "i" };

export function fold(text: string): string {
  const lower = text.toLowerCase();
  // Nearly every text is plain; the rest pays for taking its accents apart.
  // eslint-disable-next-line no-control-regex -- "only ASCII" is the question
  if (/^[\x00-\x7f]*$/.test(lower)) return lower;
  return lower
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .replace(/[ßæœøłđı]/g, (c) => LETTERS[c]!);
}

/** The words of `text`, in order, with repeats. */
export function wordsOf(text: string): string[] {
  const out: string[] = [];
  for (const [piece] of fold(text).matchAll(PIECES)) {
    if (!HAS_UNSPACED.test(piece)) {
      out.push(piece.slice(0, LONGEST));
      continue;
    }
    let from = 0;
    for (const run of piece.matchAll(UNSPACED)) {
      if (run.index > from) out.push(piece.slice(from, run.index).slice(0, LONGEST));
      const signs = [...run[0]];
      if (signs.length === 1) out.push(signs[0]!);
      for (let i = 0; i + 1 < signs.length; i++) out.push(signs[i]! + signs[i + 1]!);
      from = run.index + run[0].length;
    }
    if (from < piece.length) out.push(piece.slice(from).slice(0, LONGEST));
  }
  return out;
}

/** Whether `a` becomes `b`, or the start of `b`, with at most `most` letters added, dropped, changed or swapped. */
export function nearly(a: string, b: string, most: number): boolean {
  const width = Math.min(b.length, a.length + most);
  let before: number[] = [];
  let last = Array.from({ length: width + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= width; j++) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min(last[j - 1]! + (same ? 0 : 1), last[j]! + 1, row[j - 1]! + 1);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2]! + 1);
      row.push(cost);
      least = Math.min(least, cost);
    }
    if (least > most) return false;
    before = last;
    last = row;
  }
  // The word may be only begun: any start of `b` will do.
  return Math.min(...last.slice(Math.max(0, a.length - most))) <= most;
}
