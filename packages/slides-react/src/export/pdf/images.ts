// Pictures that go into a PDF as they are: a JPEG whole, and a PNG without see-through parts by its packed rows, which a PDF knows
// how to read. Anything else is drawn first and comes as pixels.

import { join, u16, u32 } from "./bytes.ts";

export interface JpegHead {
  width: number;
  height: number;
  /** 1 for grey, 3 for colour, 4 for a printer's inks. */
  channels: number;
  /** How a camera held it (1 to 8); a PDF shows the picture as stored, so any but 1 has to be drawn again. */
  orientation: number;
}

function exifOrientation(b: Uint8Array, from: number, to: number): number {
  if (u32(b, from) !== 0x45786966) return 1;
  const tiff = from + 6;
  const little = b[tiff] === 0x49;
  const two = (at: number) => (little ? (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) : u16(b, at));
  const four = (at: number) => (little ? two(at) + two(at + 2) * 65536 : u32(b, at));
  const list = tiff + four(tiff + 4);
  for (let i = 0; i < two(list); i++) {
    const at = list + 2 + i * 12;
    if (at + 12 > to) break;
    if (two(at) === 0x0112) return two(at + 8) || 1;
  }
  return 1;
}

/** What a JPEG says of itself; null when these bytes are none. */
export function jpegHead(b: Uint8Array): JpegHead | null {
  if (u16(b, 0) !== 0xffd8) return null;
  let orientation = 1;
  for (let at = 2; at + 9 < b.length; ) {
    if (b[at] !== 0xff) return null;
    const mark = b[at + 1]!;
    if (mark === 0xff) {
      at++;
      continue;
    }
    const length = u16(b, at + 2);
    if (mark === 0xe1) orientation = Math.max(orientation, exifOrientation(b, at + 4, at + 2 + length));
    // The frame's head holds the size; C4, C8 and CC are other tables that only look like one.
    if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) return b[at + 4] === 8 ? { width: u16(b, at + 7), height: u16(b, at + 5), channels: b[at + 9]!, orientation } : null;
    at += 2 + length;
  }
  return null;
}

/** A picture as a PDF keeps it: what its dictionary says after the size, and its bytes. */
export interface PackedPicture {
  width: number;
  height: number;
  dict: string;
  bytes: Uint8Array;
}

export function packedJpeg(bytes: Uint8Array): PackedPicture | null {
  const head = jpegHead(bytes);
  if (!head || (head.channels !== 1 && head.channels !== 3)) return null;
  return { width: head.width, height: head.height, dict: `/ColorSpace /Device${head.channels === 1 ? "Gray" : "RGB"} /BitsPerComponent 8 /Filter /DCTDecode`, bytes };
}

/** The packed rows of a PNG; null for one with see-through parts, or stored in passes. */
export function packedPng(b: Uint8Array): PackedPicture | null {
  if (u32(b, 0) !== 0x89504e47) return null;
  const [width, height, depth, kind] = [u32(b, 16), u32(b, 20), b[24]!, b[25]!];
  if (b[28] !== 0 || kind > 3 || depth > 8) return null;
  const rows: Uint8Array[] = [];
  let palette = "";
  for (let at = 8; at + 12 <= b.length; ) {
    const length = u32(b, at);
    const name = String.fromCharCode(...b.subarray(at + 4, at + 8));
    const data = b.subarray(at + 8, at + 8 + length);
    if (name === "tRNS") return null;
    if (name === "PLTE") palette = Array.from(data, (v) => v.toString(16).padStart(2, "0")).join("");
    if (name === "IDAT") rows.push(data);
    if (name === "IEND") break;
    at += 12 + length;
  }
  if (rows.length === 0 || (kind === 3 && !palette)) return null;
  const space = kind === 3 ? `[/Indexed /DeviceRGB ${palette.length / 6 - 1} <${palette}>]` : kind === 0 ? "/DeviceGray" : "/DeviceRGB";
  const dict = `/ColorSpace ${space} /BitsPerComponent ${depth} /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${kind === 2 ? 3 : 1} /BitsPerComponent ${depth} /Columns ${width} >>`;
  return { width, height, dict, bytes: join(rows) };
}
