// The two containers a film is put in: MP4 (H.264, plays everywhere) and WebM (VP9 or VP8). Both only wrap pictures the browser has
// already packed, in the order they are shown, with one track and nothing else.

export interface Packed {
  data: Uint8Array;
  /** When it is shown, in microseconds. */
  at: number;
  key: boolean;
}
export interface Film {
  width: number;
  height: number;
  /** How long the whole lasts, in microseconds. */
  length: number;
  pictures: Packed[];
}

const text = (s: string): Uint8Array => new TextEncoder().encode(s);
function join(parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
/** A number in so many bytes, largest first. */
const big = (n: number, bytes: number): number[] => Array.from({ length: bytes }, (_, i) => Math.floor(n / 256 ** (bytes - 1 - i)) % 256);

// --- MP4 -----------------------------------------------------------------------------------------------------------------------------------
const box = (type: string, ...parts: (Uint8Array | number[])[]): Uint8Array => {
  const inside = join(parts);
  return join([big(inside.length + 8, 4), text(type), inside]);
};
const full = (type: string, flags: number, ...parts: (Uint8Array | number[])[]): Uint8Array => box(type, big(flags, 4), ...parts);
const u16 = (n: number) => big(n, 2);
const u32 = (n: number) => big(n, 4);
const zeros = (n: number): number[] => new Array<number>(n).fill(0);
/** No turn, no zoom. */
const PLAIN = [...u32(0x10000), ...zeros(12), ...u32(0x10000), ...zeros(12), ...u32(0x40000000)];
/** Ticks in a second: 30 and 60 pictures a second fall on whole ticks. */
const TICKS = 90_000;

/** An MP4 of H.264 pictures. `setup` is the encoder's `avcC`, which players need before the first picture. */
export function mp4({ width, height, length, pictures }: Film, setup: Uint8Array): Blob {
  const ticks = pictures.map((p) => Math.round((p.at * TICKS) / 1e6));
  const total = Math.round((length * TICKS) / 1e6);
  const spans = ticks.map((t, i) => Math.max(1, (ticks[i + 1] ?? total) - t));
  const runs: [number, number][] = [];
  for (const span of spans) {
    const last = runs.at(-1);
    if (last && last[1] === span) last[0]++;
    else runs.push([1, span]);
  }
  const keys = pictures.flatMap((p, i) => (p.key ? [i + 1] : []));
  const ftyp = box("ftyp", text("isom"), u32(0x200), text("isomiso2avc1mp41"));
  const moov = (from: number): Uint8Array => {
    const entry = box("avc1", zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box("avcC", setup), box("colr", text("nclx"), u16(1), u16(1), u16(1), [0]));
    const table = box(
      "stbl",
      full("stsd", 0, u32(1), entry),
      full("stts", 0, u32(runs.length), runs.flatMap(([n, span]) => [...u32(n), ...u32(span)])),
      full("stss", 0, u32(keys.length), keys.flatMap(u32)),
      full("stsc", 0, u32(1), u32(1), u32(pictures.length), u32(1)),
      full("stsz", 0, u32(0), u32(pictures.length), pictures.flatMap((p) => u32(p.data.length))),
      full("stco", 0, u32(1), u32(from)),
    );
    const media = box(
      "mdia",
      full("mdhd", 0, zeros(8), u32(TICKS), u32(total), u16(0x55c4), u16(0)),
      full("hdlr", 0, u32(0), text("vide"), zeros(12), text("Video"), [0]),
      box("minf", full("vmhd", 1, zeros(8)), box("dinf", full("dref", 0, u32(1), full("url ", 1))), table),
    );
    const ms = Math.round(length / 1000);
    return box(
      "moov",
      full("mvhd", 0, zeros(8), u32(1000), u32(ms), u32(0x10000), u16(0x100), zeros(10), PLAIN, zeros(24), u32(2)),
      box("trak", full("tkhd", 3, zeros(8), u32(1), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(0), u16(0), PLAIN, u32(width * 65_536), u32(height * 65_536)), media),
    );
  };
  // The index stands before the pictures, so the film starts at once in a browser; its size does not depend on where they begin.
  const from = ftyp.length + moov(0).length + 8;
  const size = pictures.reduce((sum, p) => sum + p.data.length, 0);
  return new Blob([ftyp, moov(from), join([u32(size + 8), text("mdat")]), ...pictures.map((p) => p.data)] as BlobPart[], { type: "video/mp4" });
}

// --- WebM -----------------------------------------------------------------------------------------------------------------------------------
/** A length as EBML writes it, always in eight bytes: simple, and large enough. */
const size8 = (n: number): number[] => [1, ...big(n, 7)];
const el = (id: number, ...parts: (Uint8Array | number[])[]): Uint8Array => {
  const inside = join(parts);
  const name = big(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1);
  return join([name, size8(inside.length), inside]);
};
const uint = (n: number): number[] => big(n, n > 0xffffffff ? 6 : 4);
const float = (n: number): Uint8Array => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, n);
  return out;
};

export function webm({ width, height, length, pictures }: Film, codec: "V_VP9" | "V_VP8"): Blob {
  const head = el(0x1a45dfa3, el(0x4286, [1]), el(0x42f7, [1]), el(0x42f2, [4]), el(0x42f3, [8]), el(0x4282, text("webm")), el(0x4287, [4]), el(0x4285, [2]));
  // Times are in milliseconds.
  const info = el(0x1549a966, el(0x2ad7b1, uint(1_000_000)), el(0x4489, float(length / 1000)), el(0x4d80, text("Kasten")), el(0x5741, text("Kasten")));
  const track = el(0x1654ae6b, el(0xae, el(0xd7, [1]), el(0x73c5, [1]), el(0x9c, [0]), el(0x86, text(codec)), el(0x83, [1]), el(0xe0, el(0xb0, uint(width)), el(0xba, uint(height)))));
  const clusters: Uint8Array[] = [];
  const cues: Uint8Array[] = [];
  let group: { at: number; blocks: Uint8Array[] } | null = null;
  let position = info.length + track.length;
  const close = (): void => {
    if (!group) return;
    const cluster = el(0x1f43b675, el(0xe7, uint(group.at)), ...group.blocks);
    cues.push(el(0xbb, el(0xb3, uint(group.at)), el(0xb7, el(0xf7, [1]), el(0xf1, uint(position)))));
    position += cluster.length;
    clusters.push(cluster);
  };
  for (const picture of pictures) {
    const at = Math.round(picture.at / 1000);
    if (!group || picture.key || at - group.at > 30_000) {
      close();
      group = { at, blocks: [] };
    }
    group.blocks.push(el(0xa3, [0x81], big(at - group.at, 2), [picture.key ? 0x80 : 0], picture.data));
  }
  close();
  const inside = join([info, track, ...clusters, el(0x1c53bb6b, ...cues)]);
  return new Blob([head, join([big(0x18538067, 4), size8(inside.length)]), inside] as BlobPart[], { type: "video/webm" });
}
