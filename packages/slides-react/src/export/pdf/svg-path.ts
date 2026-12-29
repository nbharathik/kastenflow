// The `d` of an SVG path as PDF operators. A PDF knows straight lines and one kind of curve, so the others are turned into that.

import { num } from "./objects.ts";

const SIZES: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** An arc as curves, each at most a quarter of a turn; every item is the six numbers of one curve. */
function arc(x1: number, y1: number, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, x2: number, y2: number): number[][] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const [px, py] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  const short = Math.sqrt(Math.max(1, (px / rx) ** 2 + (py / ry) ** 2));
  rx *= short;
  ry *= short;
  const over = (rx * ry) ** 2 - (rx * py) ** 2 - (ry * px) ** 2;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, over / ((rx * py) ** 2 + (ry * px) ** 2)));
  const [mx, my] = [(k * rx * py) / ry, (-k * ry * px) / rx];
  const [cx, cy] = [cos * mx - sin * my + (x1 + x2) / 2, sin * mx + cos * my + (y1 + y2) / 2];
  const from = Math.atan2((py - my) / ry, (px - mx) / rx);
  let by = Math.atan2((-py - my) / ry, (-px - mx) / rx) - from;
  if (sweep && by < 0) by += 2 * Math.PI;
  if (!sweep && by > 0) by -= 2 * Math.PI;
  const steps = Math.max(1, Math.ceil(Math.abs(by) / (Math.PI / 2) - 1e-9));
  const reach = (4 / 3) * Math.tan(by / steps / 4);
  const at = (x: number, y: number) => [cx + cos * rx * x - sin * ry * y, cy + sin * rx * x + cos * ry * y];
  return Array.from({ length: steps }, (_, i) => {
    const [a, b] = [from + (by * i) / steps, from + (by * (i + 1)) / steps];
    return [...at(Math.cos(a) - reach * Math.sin(a), Math.sin(a) + reach * Math.cos(a)), ...at(Math.cos(b) + reach * Math.sin(b), Math.sin(b) - reach * Math.cos(b)), ...at(Math.cos(b), Math.sin(b))];
  });
}

/** The path in the coordinates it is written in; the caller sets the transform. A path that breaks off is drawn as far as it goes. */
export function svgPath(d: string): string {
  const parts = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const out: string[] = [];
  let [x, y, startX, startY, handleX, handleY] = [0, 0, 0, 0, 0, 0];
  let last = "";
  let command = "";
  const curve = (c: number[]) => {
    out.push(`${c.map((v) => num(v)).join(" ")} c`);
    [handleX, handleY, x, y] = [c[2]!, c[3]!, c[4]!, c[5]!];
  };
  const quadratic = (qx: number, qy: number, ex: number, ey: number) => {
    curve([x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey]);
    [handleX, handleY] = [qx, qy];
  };
  for (let i = 0; i < parts.length; ) {
    if (/[a-z]/i.test(parts[i]!)) command = parts[i++]!;
    // Lines that follow a move without a letter are lines, not moves.
    else if (command === "m") command = "l";
    else if (command === "M") command = "L";
    const kind = command.toLowerCase();
    const size = SIZES[kind];
    if (size === undefined || (kind === "z" && last === "z" && !/[a-z]/i.test(parts[i] ?? "z"))) break;
    const n: number[] = [];
    while (n.length < size && i < parts.length) {
      const part = parts[i]!;
      // The two flags of an arc may be written with nothing between them and the next number.
      if (kind === "a" && (n.length === 3 || n.length === 4) && part.length > 1 && /^[01]/.test(part)) {
        n.push(Number(part[0]));
        parts[i] = part.slice(1);
      } else {
        n.push(Number(part));
        i++;
      }
    }
    if (n.length < size || n.some(Number.isNaN)) break;
    const [ox, oy] = command === kind ? [x, y] : [0, 0];
    const p = n.map((v, k) => v + (k % 2 === 0 ? ox : oy));
    const smooth = (kinds: string) => (kinds.includes(last) ? [2 * x - handleX, 2 * y - handleY] : [x, y]) as [number, number];
    if (kind === "m" || kind === "l") {
      [x, y] = [p[0]!, p[1]!];
      if (kind === "m") [startX, startY] = [x, y];
      out.push(`${num(x)} ${num(y)} ${kind}`);
    } else if (kind === "h" || kind === "v") {
      if (kind === "h") x = n[0]! + ox;
      else y = n[0]! + oy;
      out.push(`${num(x)} ${num(y)} l`);
    } else if (kind === "c") curve(p);
    else if (kind === "s") curve([...smooth("cs"), ...p]);
    else if (kind === "q") quadratic(p[0]!, p[1]!, p[2]!, p[3]!);
    else if (kind === "t") quadratic(...smooth("qt"), p[0]!, p[1]!);
    else if (kind === "a") for (const c of arc(x, y, n[0]!, n[1]!, n[2]!, n[3] === 1, n[4] === 1, n[5]! + ox, n[6]! + oy)) curve(c);
    else {
      out.push("h");
      [x, y] = [startX, startY];
    }
    last = kind;
  }
  return out.join(" ");
}
