// Lines of plain text as the items of a list: how far in each is, and what mark it had. A number is taken off only where the list will
// give the line the same number back; one that would come out as another (a list copied from its third item on, a year) stays as words.

/** One line of a list. `list` is null for a line that keeps the number it was written with. */
export interface Item {
  words: string;
  /** From 0, the outermost. */
  level: number;
  list: "bullet" | "number" | null;
}

/** The deepest an item can be. */
const DEEPEST = 8;
/** The space before a line, its mark if it has one (`-`, `*`, a dot, `1.`, `2)`, `a.`, `ii.`), and its words. */
const LINE = /^(\s*)(?:([-*•◦▪]|(?:\d{1,3}|[a-z]|[ivx]{2,4})[.)])\s+)?(.*)$/;
const ROMAN = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];

/** Whether a mark is what the item with this number (from 1) has: `3.`, and further in `c.` or `iii.` too. */
function isNumber(mark: string, at: number, level: number): boolean {
  const written = mark.slice(0, -1);
  return written === String(at) || (level > 0 && (written === String.fromCharCode(96 + at) || written === ROMAN[at]));
}

export function itemsOf(lines: readonly string[]): Item[] {
  // One level in for each line above it that it is under, however wide the steps are.
  const open: { space: number; count: number }[] = [];
  const read = lines
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const [, before = "", mark = "", words = ""] = LINE.exec(line) ?? [];
      const space = before.replaceAll("\t", "    ").length;
      while (open.length > 0 && (open[open.length - 1]?.space ?? 0) > space) open.pop();
      if (open[open.length - 1]?.space !== space) open.push({ space, count: 0 });
      const level = Math.min(open.length - 1, DEEPEST);
      const here = open[open.length - 1] as { count: number };
      here.count++;
      const numbered = /[.)]$/.test(mark);
      return { level, mark, numbered, fits: numbered && isNumber(mark, here.count, level), words: words.trim() };
    });
  // A level is numbered when every line of it has its number.
  const ordered = (level: number): boolean => read.every((line) => line.level !== level || line.fits);
  return read.map(({ level, mark, numbered, words }) => {
    if (!numbered) return { words, level, list: "bullet" };
    return ordered(level) ? { words, level, list: "number" } : { words: `${mark} ${words}`, level, list: null };
  });
}
