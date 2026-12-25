// A TrueType font read from a `.ttf` or a `.woff` file: which glyph a character has, how wide it is, and a copy of the file that keeps
// only the glyphs a document uses.

import { i16, inflate, join, u16, u32 } from "./bytes.ts";

export interface FontFile {
  unitsPerEm: number;
  /** In units of the em, as the file gives them. */
  ascent: number;
  descent: number;
  box: [number, number, number, number];
  italicAngle: number;
  glyphs: number;
  /** The glyph of each character it has. */
  cmap: Map<number, number>;
  /** How far a glyph moves the pen, in units of the em. */
  advance(glyph: number): number;
  tables: Map<string, Uint8Array>;
}

async function tablesOf(bytes: Uint8Array): Promise<Map<string, Uint8Array> | null> {
  const kind = u32(bytes, 0);
  const tables = new Map<string, Uint8Array>();
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (kind === 0x774f4646) {
    await Promise.all(
      Array.from({ length: u16(bytes, 12) }, async (_, i) => {
        const at = 44 + i * 20;
        const [from, packed, whole] = [u32(bytes, at + 4), u32(bytes, at + 8), u32(bytes, at + 12)];
        const data = bytes.subarray(from, from + packed);
        tables.set(tag(at), packed < whole ? await inflate(data) : data);
      }),
    );
    return tables;
  }
  if (kind !== 0x00010000 && kind !== 0x74727565) return null;
  for (let i = 0; i < u16(bytes, 4); i++) {
    const at = 12 + i * 16;
    tables.set(tag(at), bytes.subarray(u32(bytes, at + 8), u32(bytes, at + 8) + u32(bytes, at + 12)));
  }
  return tables;
}

function readCmap(b: Uint8Array): Map<number, number> {
  const map = new Map<number, number>();
  let best = 0;
  let rank = -1;
  for (let i = 0; i < u16(b, 2); i++) {
    const at = u32(b, 4 + i * 8 + 4);
    const [platform, format] = [u16(b, 4 + i * 8), u16(b, at)];
    const now = platform === 1 ? -1 : format === 12 ? 2 : format === 4 ? 1 : -1;
    if (now > rank) [best, rank] = [at, now];
  }
  if (rank === 2) {
    for (let i = 0; i < u32(b, best + 12); i++) {
      const at = best + 16 + i * 12;
      const [first, last, glyph] = [u32(b, at), Math.min(u32(b, at + 4), 0x10ffff), u32(b, at + 8)];
      for (let c = first; c <= last; c++) map.set(c, glyph + c - first);
    }
  } else if (rank === 1) {
    const size = u16(b, best + 6);
    for (let i = 0; i < size; i += 2) {
      const end = u16(b, best + 14 + i);
      const start = u16(b, best + 16 + size + i);
      const delta = u16(b, best + 16 + size * 2 + i);
      const at = best + 16 + size * 3 + i;
      const range = u16(b, at);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        const glyph = range === 0 ? c : u16(b, at + range + (c - start) * 2);
        const moved = glyph === 0 ? 0 : (glyph + delta) & 0xffff;
        if (moved !== 0) map.set(c, moved);
      }
    }
  }
  return map;
}

/** The font in these bytes; null for a kind that is not read here (WOFF2, OpenType with PostScript outlines). */
export async function readFontFile(bytes: Uint8Array): Promise<FontFile | null> {
  const tables = await tablesOf(bytes);
  if (!tables) return null;
  const [head, hhea, maxp, hmtx, cmap] = ["head", "hhea", "maxp", "hmtx", "cmap"].map((name) => tables.get(name));
  if (!head || !hhea || !maxp || !hmtx || !cmap || !tables.has("glyf") || !tables.has("loca")) return null;
  const metrics = u16(hhea, 34);
  const post = tables.get("post");
  return {
    unitsPerEm: u16(head, 18),
    ascent: i16(hhea, 4),
    descent: i16(hhea, 6),
    box: [i16(head, 36), i16(head, 38), i16(head, 40), i16(head, 42)],
    italicAngle: post ? i16(post, 4) : 0,
    glyphs: u16(maxp, 4),
    cmap: readCmap(cmap),
    advance: (glyph) => u16(hmtx, Math.min(glyph, metrics - 1) * 4),
    tables,
  };
}

function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + u32(bytes, i)) >>> 0;
  return sum;
}

/** A TrueType file of these tables, with its checksums. */
export function writeFontFile(tables: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const names = [...tables.keys()].sort();
  const power = Math.floor(Math.log2(names.length));
  const head = new Uint8Array(12 + names.length * 16);
  const view = new DataView(head.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, names.length);
  view.setUint16(6, 16 << power);
  view.setUint16(8, power);
  view.setUint16(10, names.length * 16 - (16 << power));
  const parts = [head];
  let at = head.length;
  let headAt = 0;
  names.forEach((name, i) => {
    const table = tables.get(name)!;
    const padded = new Uint8Array((table.length + 3) & ~3);
    padded.set(table);
    if (name === "head") {
      padded.fill(0, 8, 12);
      headAt = at;
    }
    for (let k = 0; k < 4; k++) head[12 + i * 16 + k] = name.charCodeAt(k);
    view.setUint32(12 + i * 16 + 4, checksum(padded));
    view.setUint32(12 + i * 16 + 8, at);
    view.setUint32(12 + i * 16 + 12, table.length);
    parts.push(padded);
    at += padded.length;
  });
  const file = join(parts);
  if (headAt > 0) new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(file)) >>> 0);
  return file;
}

/** The glyphs these are built from too: an "é" can be an "e" and an accent. */
function withParts(used: Iterable<number>, glyph: (id: number) => Uint8Array): Set<number> {
  const all = new Set<number>([0]);
  const open = [...used];
  while (open.length > 0) {
    const id = open.pop()!;
    if (all.has(id)) continue;
    all.add(id);
    const data = glyph(id);
    if (data.length === 0 || i16(data, 0) >= 0) continue;
    let at = 10;
    for (let flags = 0x20; flags & 0x20; ) {
      flags = u16(data, at);
      open.push(u16(data, at + 2));
      at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    }
  }
  return all;
}

/** The font file with only these glyphs drawn. The others are empty and every glyph keeps its number. */
export function subsetFont(font: FontFile, used: Iterable<number>): Uint8Array {
  const { tables } = font;
  const [glyf, loca] = [tables.get("glyf")!, tables.get("loca")!];
  const long = u16(tables.get("head")!, 50) === 1;
  const place = (id: number) => (long ? u32(loca, id * 4) : u16(loca, id * 2) * 2);
  const glyph = (id: number) => (id < font.glyphs ? glyf.subarray(place(id), place(id + 1)) : new Uint8Array());
  const kept = withParts(used, glyph);
  const places = new Uint8Array((font.glyphs + 1) * 4);
  const view = new DataView(places.buffer);
  const parts: Uint8Array[] = [];
  let at = 0;
  for (let id = 0; id < font.glyphs; id++) {
    view.setUint32(id * 4, at);
    if (!kept.has(id)) continue;
    const data = glyph(id);
    const padded = new Uint8Array((data.length + 3) & ~3);
    padded.set(data);
    parts.push(padded);
    at += padded.length;
  }
  view.setUint32(font.glyphs * 4, at);
  const head = tables.get("head")!.slice();
  new DataView(head.buffer).setUint16(50, 1);
  const out = new Map<string, Uint8Array>();
  for (const name of ["hhea", "hmtx", "maxp", "cvt ", "fpgm", "prep"]) if (tables.has(name)) out.set(name, tables.get(name)!);
  out.set("head", head);
  out.set("loca", places);
  // A reader may refuse a table of no bytes: a document of only spaces has no outlines.
  out.set("glyf", at > 0 ? join(parts) : new Uint8Array(4));
  return writeFontFile(out);
}

/** A font of two glyphs that draw nothing, each half an em wide: what the text over a picture is written in. */
export function glyphlessFont(): Uint8Array {
  const table = (length: number, words: Record<number, number>) => {
    const bytes = new Uint8Array(length);
    const view = new DataView(bytes.buffer);
    for (const [at, value] of Object.entries(words)) view.setUint16(Number(at), value & 0xffff);
    return bytes;
  };
  return writeFontFile(
    new Map([
      ["head", table(54, { 0: 1, 4: 1, 12: 0x5f0f, 14: 0x3cf5, 18: 1000, 36: 0, 38: 0, 40: 500, 42: 1000, 46: 8, 48: 2, 50: 0 })],
      ["hhea", table(36, { 0: 1, 4: 800, 6: -200, 10: 500, 34: 1 })],
      ["maxp", table(32, { 0: 1, 4: 2, 14: 2 })],
      ["hmtx", table(6, { 0: 500 })],
      ["loca", table(6, {})],
      ["glyf", table(4, {})],
    ]),
  );
}
