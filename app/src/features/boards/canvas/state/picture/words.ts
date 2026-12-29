// Words in a picture: SVG does not wrap lines, so they are broken here by
// how wide each word is, and what does not fit its box ends in "…".

/** How wide `text` is in pixels at a size and weight. */
export type Measure = (text: string, size: number, bold: boolean) => number;

/** The letters every computer has; the picture is drawn and measured in the same ones. */
export const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

/** Measures with the window's own canvas; without one (a test), by a usual letter's width. */
export function measurer(): Measure {
  const context = typeof CanvasRenderingContext2D === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!context) return (text, size, bold) => text.length * size * (bold ? 0.58 : 0.54);
  return (text, size, bold) => {
    context.font = `${bold ? 600 : 400} ${size}px ${FONT}`;
    return context.measureText(text).width;
  };
}

export interface Line {
  text: string;
  size: number;
  bold: boolean;
  /** How far down the line's box is from the top of the text, and how tall it is. */
  top: number;
  height: number;
  muted?: boolean;
}

/** One paragraph broken into lines no wider than `width`; a word longer than a line is cut. */
export function wrap(text: string, width: number, size: number, bold: boolean, measure: Measure): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (words: string) => measure(words, size, bold) <= width;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (fits(line ? `${line} ${word}` : word)) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of word) {
      if (line && !fits(line + letter)) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

/** Markdown marks taken off a line: a picture shows the words. */
function plain(text: string): string {
  return text
    .replace(/\[\[([^\]\n]+)\]\]/g, (_, link: string) => link.split("|").pop()!)
    .replace(/\[([^\]\n]+)\]\([^)\n]*\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\*([^*\n]+)\*/g, (_, ...found: (string | undefined)[]) => found.slice(0, 4).find((part) => part !== undefined) ?? "");
}

const HEADINGS = [20, 16, 14];

/** A sticky's or shape's words as lines, headings larger, lists and to-dos with their marks. */
export function markdownLines(text: string, width: number, measure: Measure): Line[] {
  const out: Line[] = [];
  let top = 0;
  for (const raw of text.split(/\r?\n/)) {
    const heading = /^(#{1,3})\s+(.*)$/.exec(raw);
    const size = heading ? HEADINGS[heading[1]!.length - 1]! : 14;
    const said = heading ? heading[2]! : raw.replace(/^\s*[-*+]\s+\[ \]\s+/, "☐ ").replace(/^\s*[-*+]\s+\[[xX]\]\s+/, "☑ ").replace(/^\s*[-*+]\s+/, "• ").replace(/^>\s?/, "");
    const height = Math.round(size * 1.45);
    for (const line of wrap(plain(said), width, size, Boolean(heading), measure)) {
      out.push({ text: line, size, bold: Boolean(heading), top, height });
      top += height;
    }
  }
  return out;
}

/** The lines that fit in `height`, the last one saying "…" when some do not. */
export function fitting(lines: readonly Line[], height: number): Line[] {
  const kept = lines.filter((line, i) => i === 0 || line.top + line.height <= height);
  const last = kept[kept.length - 1];
  if (last && kept.length < lines.length) kept[kept.length - 1] = { ...last, text: `${last.text}…` };
  return kept;
}
