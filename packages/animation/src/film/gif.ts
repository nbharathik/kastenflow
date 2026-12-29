// Writes an animated GIF: one palette for the whole film, each picture only where it differs from the last, packed with LZW. Drawings
// have few colours and flat areas, so no dots are mixed in: the picture stays clean and the file small.

/** The red, green and blue of up to 255 colours; the last place is kept for "nothing changed here". */
export type Palette = number[];
const CLEAR = 255;

/** How often each colour comes up, by its 5 or 6 leading bits. */
export class ColourCount {
  private counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  add(data: Uint8ClampedArray, every = 1): void {
    for (let i = 0; i < data.length; i += 4 * every) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      const c = this.counts.get(key);
      if (c) {
        c.n++;
        c.r += r;
        c.g += g;
        c.b += b;
      } else this.counts.set(key, { n: 1, r, g, b });
    }
  }
  /** The best 255 colours: boxes of colours are cut in two until there are enough, the box with the widest spread first. */
  palette(): Palette {
    type Entry = { n: number; c: [number, number, number] };
    const all: Entry[] = [...this.counts.values()].map(({ n, r, g, b }) => ({ n, c: [r / n, g / n, b / n] }));
    const boxOf = (entries: Entry[]) => {
      const spread = [0, 1, 2].map((i) => Math.max(...entries.map((e) => e.c[i]!)) - Math.min(...entries.map((e) => e.c[i]!)));
      const axis = spread.indexOf(Math.max(...spread));
      const weight = entries.reduce((sum, e) => sum + e.n, 0);
      return { entries, axis, worth: entries.length > 1 ? spread[axis]! * Math.sqrt(Math.min(weight, 20_000)) : 0 };
    };
    // Reduced in advance: a very colourful picture has far more colours than are worth looking at one by one.
    const boxes = [boxOf(all.sort((a, b) => b.n - a.n).slice(0, 20_000))];
    while (boxes.length < CLEAR) {
      let at = 0;
      for (let i = 1; i < boxes.length; i++) if (boxes[i]!.worth > boxes[at]!.worth) at = i;
      const box = boxes[at]!;
      if (!box.worth) break;
      const sorted = box.entries.sort((a, b) => a.c[box.axis]! - b.c[box.axis]!);
      const half = sorted.reduce((sum, e) => sum + e.n, 0) / 2;
      let [cut, sum] = [1, sorted[0]!.n];
      while (cut < sorted.length - 1 && sum + sorted[cut]!.n <= half) sum += sorted[cut++]!.n;
      boxes.splice(at, 1, boxOf(sorted.slice(0, cut)), boxOf(sorted.slice(cut)));
    }
    return boxes.flatMap(({ entries }) => {
      const n = entries.reduce((sum, e) => sum + e.n, 0) || 1;
      return [0, 1, 2].map((i) => Math.round(entries.reduce((sum, e) => sum + e.c[i]! * e.n, 0) / n));
    });
  }
}

/** Packs the numbers of a picture (LZW, as GIF has it), in blocks of at most 255 bytes. */
export function lzw(pixels: Uint8Array): number[] {
  const out: number[] = [];
  let [bits, held] = [0, 0];
  let size = 9;
  const put = (code: number): void => {
    held |= code << bits;
    bits += size;
    while (bits >= 8) {
      out.push(held & 255);
      held >>>= 8;
      bits -= 8;
    }
  };
  let table = new Map<number, number>();
  let next = 258;
  put(256);
  let prefix = pixels[0]!;
  for (let i = 1; i < pixels.length; i++) {
    const pixel = pixels[i]!;
    const key = (prefix << 8) | pixel;
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    put(prefix);
    if (next === 4096) {
      put(256);
      table = new Map();
      next = 258;
      size = 9;
    } else {
      table.set(key, next);
      if (next === 1 << size && size < 12) size++;
      next++;
    }
    prefix = pixel;
  }
  put(prefix);
  put(257);
  if (bits > 0) out.push(held & 255);
  const blocks: number[] = [8];
  for (let i = 0; i < out.length; i += 255) {
    const part = out.slice(i, i + 255);
    blocks.push(part.length, ...part);
  }
  blocks.push(0);
  return blocks;
}

const word = (n: number): [number, number] => [n & 255, (n >> 8) & 255];

export class GifWriter {
  private parts: Uint8Array[] = [];
  private last: Uint8Array | null = null;
  private near = new Map<number, number>();
  /** The picture that is still open: its time is known when the next one comes. */
  private open: { head: number[]; body: number[]; ms: number } | null = null;
  private late = 0;

  constructor(
    private width: number,
    private height: number,
    private palette: Palette,
  ) {
    const colours = Array.from({ length: 768 }, (_, i) => palette[i] ?? 0);
    this.push([...new TextEncoder().encode("GIF89a"), ...word(width), ...word(height), 0xf7, 0, 0, ...colours]);
    // It plays again and again.
    this.push([0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, 0, 0, 0]);
  }
  private push(bytes: number[]): void {
    this.parts.push(Uint8Array.from(bytes));
  }
  private nearest(r: number, g: number, b: number): number {
    const key = (r << 16) | (g << 8) | b;
    let best = this.near.get(key);
    if (best !== undefined) return best;
    best = 0;
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.palette.length; i += 3) {
      const d = (this.palette[i]! - r) ** 2 * 2 + (this.palette[i + 1]! - g) ** 2 * 4 + (this.palette[i + 2]! - b) ** 2 * 3;
      if (d < least) [least, best] = [d, i / 3];
    }
    if (this.near.size > 200_000) this.near.clear();
    this.near.set(key, best);
    return best;
  }
  add(data: Uint8ClampedArray, ms: number): void {
    const { width, height, last } = this;
    const now = new Uint8Array(width * height);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let i = 0; i < now.length; i++) {
      now[i] = this.nearest(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
      if (last && last[i] === now[i]) continue;
      const [x, y] = [i % width, (i / width) | 0];
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    if (right < 0) {
      // The same picture stays longer.
      if (this.open) this.open.ms += ms;
      return;
    }
    this.close();
    const [w, h] = [right - left + 1, bottom - top + 1];
    const pixels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = (y + top) * width + x + left;
        pixels[y * w + x] = last && last[at] === now[at] ? CLEAR : now[at]!;
      }
    }
    this.open = { head: [0x2c, ...word(left), ...word(top), ...word(w), ...word(h), 0], body: lzw(pixels), ms };
    this.last = now;
  }
  private close(): void {
    if (!this.open) return;
    // Hundredths of a second; what is lost by rounding is given to the next picture.
    const wanted = this.open.ms / 10 + this.late;
    const hundredths = Math.max(2, Math.round(wanted));
    this.late = wanted - hundredths;
    this.push([0x21, 0xf9, 4, 0x05, ...word(Math.min(65_535, hundredths)), CLEAR, 0, ...this.open.head]);
    this.parts.push(Uint8Array.from(this.open.body));
    this.open = null;
  }
  finish(): Blob {
    this.close();
    this.push([0x3b]);
    return new Blob(this.parts as BlobPart[], { type: "image/gif" });
  }
}
