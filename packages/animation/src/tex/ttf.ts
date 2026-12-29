// Reads the outline of a letter out of a TrueType font file: which sign has which outline, and the outline as an SVG path. Only what
// formula fonts use. The formulas' fonts come with the app, so a formula can be a drawing that needs no font at all.

export interface Font {
  /** The signs' units to one em. */
  em: number;
  ascent: number;
  /** The outline of a sign as path data, with y down from the base line; nothing for a space or a sign the font has not. */
  path(code: number): string | null;
}

interface Point {
  x: number;
  y: number;
  on: boolean;
}

const round = (n: number): number => Math.round(n * 10) / 10;

/** One closed line of points, where every second one may be a control point that lies off the line. */
function contourPath(points: Point[]): string {
  if (points.length < 2) return "";
  const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
  const first = points[0]!;
  const start = first.on ? first : points.at(-1)!.on ? points.at(-1)! : mid(first, points.at(-1)!);
  let d = `M${round(start.x)} ${round(-start.y)}`;
  let control: Point | null = null;
  for (const point of [...(first.on ? points.slice(1) : points), start]) {
    if (point.on) {
      d += control ? `Q${round(control.x)} ${round(-control.y)} ${round(point.x)} ${round(-point.y)}` : `L${round(point.x)} ${round(-point.y)}`;
      control = null;
    } else {
      if (control) {
        const m = mid(control, point);
        d += `Q${round(control.x)} ${round(-control.y)} ${round(m.x)} ${round(-m.y)}`;
      }
      control = point;
    }
  }
  return `${d}Z`;
}

export function readFont(data: ArrayBuffer): Font {
  const v = new DataView(data);
  const tables = new Map<string, number>();
  for (let i = 0; i < v.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3)), v.getUint32(at + 8));
  }
  const table = (name: string): number => {
    const at = tables.get(name);
    if (at === undefined) throw new Error(`The font has no ${name} table.`);
    return at;
  };
  const [head, hhea, cmap, loca, glyf] = [table("head"), table("hhea"), table("cmap"), table("loca"), table("glyf")];
  const long = v.getInt16(head + 50) === 1;
  const glyphs = v.getUint16(table("maxp") + 4);
  const offset = (id: number): number => glyf + (long ? v.getUint32(loca + id * 4) : v.getUint16(loca + id * 2) * 2);

  // The table that tells which sign has which outline (format 4, which every such font has).
  let sub = 0;
  for (let i = 0; i < v.getUint16(cmap + 2); i++) {
    const at = cmap + v.getUint32(cmap + 4 + i * 8 + 4);
    if (v.getUint16(at) === 4) sub = at;
  }
  const count = sub ? v.getUint16(sub + 6) / 2 : 0;
  const idOf = (code: number): number => {
    for (let i = 0; i < count; i++) {
      const last = v.getUint16(sub + 14 + i * 2);
      if (code > last) continue;
      const first = v.getUint16(sub + 16 + count * 2 + i * 2);
      if (code < first) return 0;
      const delta = v.getInt16(sub + 16 + count * 4 + i * 2);
      const rangeAt = sub + 16 + count * 6 + i * 2;
      const range = v.getUint16(rangeAt);
      if (range === 0) return (code + delta) & 0xffff;
      const id = v.getUint16(rangeAt + range + (code - first) * 2);
      return id === 0 ? 0 : (id + delta) & 0xffff;
    }
    return 0;
  };

  const contours = (id: number, depth = 0): Point[][] => {
    if (id < 0 || id >= glyphs || depth > 4 || offset(id) === offset(id + 1)) return [];
    let at = offset(id);
    const lines = v.getInt16(at);
    at += 10;
    if (lines < 0) {
      // Made of other signs, each moved and perhaps scaled.
      const out: Point[][] = [];
      for (let flags = 0x20; flags & 0x20; ) {
        flags = v.getUint16(at);
        const part = v.getUint16(at + 2);
        at += 4;
        const words = Boolean(flags & 1);
        const [dx, dy] = flags & 2 ? (words ? [v.getInt16(at), v.getInt16(at + 2)] : [v.getInt8(at), v.getInt8(at + 1)]) : [0, 0];
        at += words ? 4 : 2;
        const small = () => {
          at += 2;
          return v.getInt16(at - 2) / 16384;
        };
        let [a, b, c, d] = [1, 0, 0, 1];
        if (flags & 8) a = d = small();
        else if (flags & 0x40) [a, d] = [small(), small()];
        else if (flags & 0x80) [a, b, c, d] = [small(), small(), small(), small()];
        for (const line of contours(part, depth + 1)) out.push(line.map((p) => ({ x: a * p.x + c * p.y + dx, y: b * p.x + d * p.y + dy, on: p.on })));
      }
      return out;
    }
    const ends = Array.from({ length: lines }, (_, i) => v.getUint16(at + i * 2));
    at += lines * 2;
    at += 2 + v.getUint16(at);
    const total = (ends.at(-1) ?? -1) + 1;
    const flags: number[] = [];
    while (flags.length < total) {
      const flag = v.getUint8(at++);
      flags.push(flag);
      if (flag & 8) for (let n = v.getUint8(at++); n > 0; n--) flags.push(flag);
    }
    const along = (short: number, same: number): number[] => {
      let value = 0;
      return flags.slice(0, total).map((flag) => {
        if (flag & short) value += flag & same ? v.getUint8(at++) : -v.getUint8(at++);
        else if (!(flag & same)) {
          value += v.getInt16(at);
          at += 2;
        }
        return value;
      });
    };
    const xs = along(2, 16);
    const ys = along(4, 32);
    let from = 0;
    return ends.map((end) => {
      const line = xs.slice(from, end + 1).map((x, i) => ({ x, y: ys[from + i]!, on: Boolean(flags[from + i]! & 1) }));
      from = end + 1;
      return line;
    });
  };

  const kept = new Map<number, string | null>();
  return {
    em: v.getUint16(head + 18),
    ascent: v.getInt16(hhea + 4),
    path(code) {
      if (!kept.has(code)) kept.set(code, contours(idOf(code)).map(contourPath).join("") || null);
      return kept.get(code)!;
    },
  };
}
