// Bytes for the files the PDF tools read and write: numbers, joining, and the zlib streams a PDF and a WOFF font are made of.

export const u16 = (b: Uint8Array, at: number): number => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
export const i16 = (b: Uint8Array, at: number): number => (u16(b, at) << 16) >> 16;
export const u32 = (b: Uint8Array, at: number): number => u16(b, at) * 65536 + u16(b, at + 2);

export function join(parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** Text whose every character is below 256, one byte each. */
export function latin(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

async function through(bytes: Uint8Array, stream: { readable: ReadableStream; writable: WritableStream }): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // A stream that fails says so to the reader too, where it is caught; here it would only be told twice.
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const parts: Uint8Array[] = [];
  const reader = (stream.readable as ReadableStream<Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return join(parts);
    parts.push(value);
  }
}

/** The bytes packed as zlib; null where this browser cannot, and the file keeps them as they are. */
export async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  return typeof CompressionStream === "undefined" ? null : through(bytes, new CompressionStream("deflate"));
}

export async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  return through(bytes, new DecompressionStream("deflate"));
}
