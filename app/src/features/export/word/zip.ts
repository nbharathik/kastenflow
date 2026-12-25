// The package a Word file is: a ZIP file whose entries are pressed, where the browser can do that. The text of a page takes a tenth of
// the room then. Pictures are pressed already and are stored as they are.

import { crc32 } from "@kasten-slides/react/export-kit";

export interface Part {
  name: string;
  bytes: Uint8Array;
}

const PRESSED = /\.(?:png|jpe?g|gif)$/i;

async function deflated(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new CompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    // A failure to write is told by the reading side as well, which is the one that is waited for.
    void writer.write(bytes as BufferSource).catch(() => {});
    void writer.close().catch(() => {});
    const chunks: Uint8Array[] = [];
    const reader = stream.readable.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) chunks.push(next.value);
    return joined(chunks);
  } catch {
    // An older browser knows the class but not this kind: the entry is stored.
    return null;
  }
}

function joined(chunks: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** 1 January 1980, the first day ZIP knows: the same pages make the same file. */
const DAY = (1 << 5) | 1;

/** The parts as one ZIP file, in the order given. Names are plain ASCII. */
export async function packed(parts: readonly Part[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let at = 0;
  for (const part of parts) {
    const name = encoder.encode(part.name);
    const pressed = PRESSED.test(part.name) ? null : await deflated(part.bytes);
    const data = pressed && pressed.length < part.bytes.length ? pressed : part.bytes;
    // The part both heads share: version, flags, method, time, day, checksum, sizes, name's length, extra's length.
    const shared = (view: DataView, from: number) => {
      view.setUint16(from, 20, true);
      view.setUint16(from + 4, data === part.bytes ? 0 : 8, true);
      view.setUint16(from + 8, DAY, true);
      view.setUint32(from + 10, crc32(part.bytes), true);
      view.setUint32(from + 14, data.length, true);
      view.setUint32(from + 18, part.bytes.length, true);
      view.setUint16(from + 22, name.length, true);
    };
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    shared(localView, 4);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    shared(centralView, 6);
    centralView.setUint32(42, at, true);
    central.set(name, 46);
    directory.push(central);
    chunks.push(local, data);
    at += local.length + data.length;
  }
  const size = directory.reduce((sum, d) => sum + d.length, 0);
  if (at + size > 0xffffffff || parts.length > 0xffff) throw new Error("These pages are too large for one Word file.");
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, parts.length, true);
  view.setUint16(10, parts.length, true);
  view.setUint32(12, size, true);
  view.setUint32(16, at, true);
  return joined([...chunks, ...directory, end]);
}
