// A PDF file as a list of numbered objects. Objects without a stream are packed together, and so is the table that finds them, which
// keeps a file with thousands of small ones (a tagged table) small.

import { deflate, join, latin } from "./bytes.ts";

/** A number as a PDF writes it: never with an exponent. */
export function num(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return "0";
  const text = value.toFixed(digits);
  return text.includes(".") ? text.replace(/\.?0+$/, "").replace(/^-0$/, "0") : text;
}

/** Any text as a PDF string. */
export function textString(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return `(${text.replace(/[\\()]/g, "\\$&")})`;
  return `<FEFF${utf16(text)}>`;
}

/** The UTF-16 of a text in hexadecimal digits. */
export function utf16(text: string): string {
  let hex = "";
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, "0");
  return hex.toUpperCase();
}

const PACKED = 200;

export class PdfObjects {
  private count = 1;
  private parts: Uint8Array[] = [];
  private length = 0;
  private offsets = new Map<number, number>();
  private small: { id: number; body: string }[] = [];

  /** `plain` leaves everything readable: nothing packed, a table of the old kind. */
  constructor(readonly plain = false) {
    // The second line is bytes above 127, which tells programs the file is not plain text.
    this.write(latin("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"));
  }

  private write(bytes: Uint8Array): void {
    this.parts.push(bytes);
    this.length += bytes.length;
  }

  /** A number for an object that is written later. */
  reserve(): number {
    return this.count++;
  }

  /** An object without a stream; `body` is its whole text. */
  put(body: string, id = this.reserve()): number {
    if (this.plain) {
      this.offsets.set(id, this.length);
      this.write(latin(`${id} 0 obj\n${body}\nendobj\n`));
    } else this.small.push({ id, body });
    return id;
  }

  /** An object with a stream; `dict` is what stands between `<<` and `>>`, without the length. Bytes that are packed already bring their `/Filter` in `dict`. */
  async stream(dict: string, bytes: Uint8Array, { id = this.reserve(), pack = true }: { id?: number; pack?: boolean } = {}): Promise<number> {
    const packed = pack && !this.plain ? await deflate(bytes) : null;
    const body = packed ?? bytes;
    this.offsets.set(id, this.length);
    this.write(latin(`${id} 0 obj\n<< ${dict}${packed ? " /Filter /FlateDecode" : ""} /Length ${body.length} >>\nstream\n`));
    this.write(body);
    this.write(latin("\nendstream\nendobj\n"));
    return id;
  }

  /** The finished file; `trailer` names the catalogue and the info. */
  async finish(trailer: string): Promise<Uint8Array> {
    return this.plain ? this.finishPlain(trailer) : this.finishPacked(trailer);
  }

  private finishPlain(trailer: string): Uint8Array {
    const table = this.length;
    let text = `xref\n0 ${this.count}\n0000000000 65535 f \n`;
    for (let id = 1; id < this.count; id++) {
      const at = this.offsets.get(id);
      text += at === undefined ? "0000000000 00000 f \n" : `${String(at).padStart(10, "0")} 00000 n \n`;
    }
    this.write(latin(`${text}trailer\n<< /Size ${this.count} ${trailer} >>\nstartxref\n${table}\n%%EOF\n`));
    return join(this.parts);
  }

  private async finishPacked(trailer: string): Promise<Uint8Array> {
    const inside = new Map<number, [stream: number, index: number]>();
    for (let from = 0; from < this.small.length; from += PACKED) {
      const group = this.small.slice(from, from + PACKED);
      let head = "";
      let body = "";
      for (const one of group) {
        head += `${one.id} ${body.length} `;
        body += `${one.body}\n`;
      }
      const id = await this.stream(`/Type /ObjStm /N ${group.length} /First ${head.length}`, latin(head + body));
      group.forEach((one, i) => inside.set(one.id, [id, i]));
    }
    const id = this.reserve();
    const table = this.length;
    this.offsets.set(id, table);
    const rows = new Uint8Array(this.count * 7);
    const view = new DataView(rows.buffer);
    for (let n = 0; n < this.count; n++) {
      const at = this.offsets.get(n);
      const packed = inside.get(n);
      if (at !== undefined) {
        rows[n * 7] = 1;
        view.setUint32(n * 7 + 1, at);
      } else if (packed) {
        rows[n * 7] = 2;
        view.setUint32(n * 7 + 1, packed[0]);
        view.setUint16(n * 7 + 5, packed[1]);
      } else if (n === 0) view.setUint16(5, 0xffff);
    }
    await this.stream(`/Type /XRef /Size ${this.count} /W [1 4 2] ${trailer}`, rows, { id });
    this.write(latin(`startxref\n${table}\n%%EOF\n`));
    return join(this.parts);
  }
}
