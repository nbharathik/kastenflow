// The picture a shared link shows when its page has none: the page's title on
// paper, with the project it is a part of above it.

const W = 1200;
const H = 630;
const EDGE = 96;
const LINES = 4;
const PAPER = "#fbfaf8";
const INK = "#2b2a28";
const MUTED = "#64615c";
const LINE = "#dedbd5";
const font = (weight: number, size: number) => `${weight} ${size}px "Inter Variable", Inter, "Segoe UI", system-ui, sans-serif`;

/** `text` in lines no wider than `width`; a word that is wider by itself is cut. */
export function wrapped(text: string, width: number, measure: (line: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (measure(line ? `${line} ${word}` : word) <= width) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of word) {
      if (line && measure(line + letter) > width) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  return line ? [...lines, line] : lines;
}

export async function drawCard(title: string, over: string | null): Promise<Uint8Array | null> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext("2d");
  if (!context) return null;
  // The window's own font; without it the system's stands in.
  await document.fonts?.load(font(650, 80), title).catch(() => []);
  context.fillStyle = PAPER;
  context.fillRect(0, 0, W, H);
  const width = W - 2 * EDGE;
  const measure = (line: string) => context.measureText(line).width;
  let size = 88;
  let lines: string[] = [];
  for (; size >= 52; size -= 12) {
    context.font = font(650, size);
    lines = wrapped(title, width, measure);
    if (lines.length <= (size > 64 ? 3 : LINES)) break;
  }
  size = Math.max(size, 52);
  if (lines.length > LINES) lines = [...lines.slice(0, LINES - 1), `${lines[LINES - 1]!.slice(0, -1)}…`];
  const lead = size * 1.16;
  context.textBaseline = "alphabetic";
  context.fillStyle = INK;
  lines.forEach((line, i) => context.fillText(line, EDGE, H - EDGE - 8 - (lines.length - 1 - i) * lead));
  context.fillStyle = LINE;
  context.fillRect(EDGE, EDGE + (over ? 56 : 0), width, 2);
  if (over) {
    context.fillStyle = MUTED;
    context.font = font(500, 32);
    const [first = "", ...rest] = wrapped(over, width - 40, measure);
    context.fillText(rest.length > 0 ? `${first}…` : first, EDGE, EDGE + 24);
  }
  return pngOf(canvas);
}

export async function pngOf(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}
