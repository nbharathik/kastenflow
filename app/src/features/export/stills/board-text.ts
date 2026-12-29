// Words set in lines for a picture of a whiteboard. A picture that only uses the reader's fonts cannot ask how wide a word will be, so
// widths are reckoned from the letters, a little on the wide side: a line may end early but never runs over its box. Pure.

/** A piece of a line in one look. */
export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: boolean;
}

export interface TextLine {
  runs: Run[];
  size: number;
  /** Its height, and how far in from the left it starts. */
  height: number;
  indent: number;
  /** What stands before the words: a bullet, a number, a box to tick. */
  mark?: string;
  quote?: boolean;
  done?: boolean;
}

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
/** Marks over other letters, and the joiners in an emoji. */
const NOTHING = /\p{Mn}|\p{Cf}|\p{Variation_Selector}/u;

function letter(c: string): number {
  if (NOTHING.test(c)) return 0;
  if (WIDE.test(c)) return 1.05;
  if (/[iljI.,:;'’|!]/.test(c)) return 0.29;
  if (/[ \u00a0]/.test(c)) return 0.29;
  if (/[ftr()[\]{}/\\"“”*-]/.test(c)) return 0.4;
  if (/[mwMW%@—…]/.test(c)) return 0.92;
  if (/\p{Lu}/u.test(c)) return 0.71;
  return 0.6;
}

/** How wide `text` may be at `size` pixels. */
export function widthOf(text: string, size: number, run: Pick<Run, "bold" | "code"> = {}): number {
  let em = 0;
  for (const c of text) em += run.code && !WIDE.test(c) ? 0.62 : letter(c);
  return em * size * (run.bold ? 1.06 : 1);
}

/** `runs` in lines no wider than `width`, broken between words, and inside one only when it is longer than a line. */
export function wrap(runs: readonly Run[], size: number, width: number): Run[][] {
  const lines: Run[][] = [];
  let current: Run[] = [];
  let used = 0;
  const end = () => {
    // The space a line was broken at is no part of it: a centred one would stand off its middle.
    const last = current.at(-1);
    if (last) last.text = last.text.trimEnd();
    lines.push(current.filter((run) => run.text !== ""));
    current = [];
    used = 0;
  };
  const put = (text: string, run: Run, wide: number) => {
    const last = current.at(-1);
    if (last && last.bold === run.bold && last.italic === run.italic && last.code === run.code && last.link === run.link) last.text += text;
    else current.push({ ...run, text });
    used += wide;
  };
  for (const run of runs) {
    for (const piece of run.text.match(/\s+|\S+/g) ?? []) {
      const wide = widthOf(piece, size, run);
      if (/^\s/.test(piece)) {
        // A line never begins with the space it was broken at.
        if (used > 0 && used + wide <= width) put(" ", run, widthOf(" ", size, run));
        else if (used > 0) end();
        continue;
      }
      if (used > 0 && used + wide > width) end();
      if (wide <= width) {
        put(piece, run, wide);
        continue;
      }
      for (const c of piece) {
        const one = widthOf(c, size, run);
        if (used > 0 && used + one > width) end();
        put(c, run, one);
      }
    }
  }
  if (current.length > 0) end();
  return lines.length > 0 ? lines : [[]];
}

const INLINE = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|!?\[\[[^\]\n]+\]\]|!?\[[^\]\n]*\]\([^)\n]*\)|\*[^*\s][^*\n]*\*|(?<![\p{L}\p{N}])_[^_\n]+_(?![\p{L}\p{N}]))/gu;

/** One line of Markdown in its looks, as a sticky shows it. */
export function runsOf(text: string): Run[] {
  const out: Run[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const token = match[0];
    const at = match.index;
    if (at > last) out.push({ text: text.slice(last, at) });
    if (/^(\*\*|__)/.test(token)) out.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith("`")) out.push({ text: token.slice(1, -1), code: true });
    else if (/^!?\[\[/.test(token)) out.push({ text: token.replace(/^!?\[\[|\]\]$/g, "").split("|").pop()!, link: true });
    else if (/^!?\[/.test(token)) out.push({ text: token.slice(token.indexOf("[") + 1, token.lastIndexOf("](")), link: true });
    else out.push({ text: token.slice(1, -1), italic: true });
    last = at + token.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The lines of a sticky's Markdown (headings, lists, to-dos, quotes) in a box `width` wide. */
export function linesOf(markdown: string, width: number, base = 14, leading = 1.45): TextLine[] {
  const out: TextLine[] = [];
  const add = (text: string, look: { size?: number; bold?: boolean; indent?: number; mark?: string; quote?: boolean; done?: boolean } = {}) => {
    const { size = base, bold, indent = 0, mark, ...rest } = look;
    const runs = runsOf(text).map((run) => (bold ? { ...run, bold } : run));
    const height = Math.round(size * (size > base ? 1.35 : leading) * 10) / 10;
    wrap(runs, size, Math.max(size, width - indent)).forEach((line, i) => out.push({ runs: line, size, height, indent, ...(mark && i === 0 ? { mark } : {}), ...rest }));
  };
  for (const text of markdown.split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    const task = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(text);
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(text);
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(text);
    const quote = /^>\s?(.*)$/.exec(text);
    if (heading) add(heading[2]!, { size: heading[1]!.length === 1 ? base + 6 : heading[1]!.length === 2 ? base + 2 : base, bold: true });
    else if (task) add(task[2]!, { indent: 20, mark: task[1] === " " ? "☐" : "☑", done: task[1] !== " " });
    else if (bullet) add(bullet[1]!, { indent: 16, mark: "•" });
    else if (numbered) add(numbered[2]!, { indent: 20, mark: `${numbered[1]}.` });
    else if (quote) add(quote[1]!, { indent: 12, quote: true });
    else if (!text.trim()) out.push({ runs: [], size: base, height: base * 0.6, indent: 0 });
    else add(text);
  }
  return out;
}

/** The first of `lines` that fit in `height`; the last ends in "…" when some are left out. */
export function fitted(lines: readonly TextLine[], height: number, width: number): { lines: TextLine[]; cut: boolean } {
  let used = 0;
  let count = 0;
  // Half a pixel of rounding never costs a line.
  while (count < lines.length && used + lines[count]!.height <= height + 0.5) used += lines[count++]!.height;
  if (lines.slice(count).every((line) => line.runs.length === 0)) return { lines: lines.slice(0, count), cut: false };
  const kept = lines.slice(0, Math.max(1, count));
  const last = kept.at(-1)!;
  const runs = last.runs.map((run) => ({ ...run }));
  const room = width - last.indent - widthOf("…", last.size);
  while (runs.length > 0 && runs.reduce((sum, run) => sum + widthOf(run.text, last.size, run), 0) > room) {
    const end = runs.at(-1)!;
    end.text = [...end.text].slice(0, -1).join("");
    if (!end.text) runs.pop();
  }
  const end = runs.at(-1);
  if (end) end.text = `${end.text.trimEnd()}…`;
  else runs.push({ text: "…" });
  return { lines: [...kept.slice(0, -1), { ...last, runs }], cut: true };
}

export const heightOf = (lines: readonly TextLine[]): number => lines.reduce((sum, line) => sum + line.height, 0);
