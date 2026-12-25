// How the picture of a whiteboard is written: colours as plain hex, and words as real `<text>`, with nothing a reader of SVG may not
// know (no styles, no HTML inside). Pure.

import { PRESETS } from "../../boards/canvas/colors";
import type { Run, TextLine } from "./board-text";

export interface Palette {
  board: string;
  card: string;
  ink: string;
  muted: string;
  accent: string;
  line: string;
  presets: Readonly<Record<string, string>>;
}

/** The board's own colours (`canvas/styles/canvas.css`), on white: a tinted ground would print as a grey sheet. */
export const PALETTES: Record<"light" | "dark", Palette> = {
  light: { board: "#ffffff", card: "#ffffff", ink: "#31302e", muted: "#64615c", accent: "#0075de", line: "#dcdbd8", presets: { "1": "#e5484d", "2": "#ef6c1a", "3": "#d69e00", "4": "#2b9a66", "5": "#0b98b8", "6": "#8e4ec6" } },
  dark: { board: "#151515", card: "#1f1f1f", ink: "#e8e7e4", muted: "#a3a29f", accent: "#4b9bf5", line: "#3a3a39", presets: { "1": "#ff6b6f", "2": "#ff8b3e", "3": "#f5c542", "4": "#4cc38a", "5": "#3ec5e6", "6": "#b98cf2" } },
};

/** A colour of the board as hex; undefined for none. */
export function tintOf(palette: Palette, color: string | undefined): string | undefined {
  if (!color) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  return palette.presets[color] ?? PRESETS.find((p) => p.name.toLowerCase() === color.toLowerCase() && p.value.startsWith("#"))?.value;
}

const part = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);

/** `share` of `a` in `b`, as the styles' `color-mix` in sRGB. */
export function mix(a: string, b: string, share: number): string {
  return `#${[1, 3, 5].map((at) => Math.round(part(a, at) * share + part(b, at) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

// A character XML does not know would make the whole picture unreadable.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
export const esc = (text: string): string => text.replace(FORBIDDEN, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const n = (value: number): string => String(Math.round(value * 10) / 10);

export const SANS = "Inter, 'Segoe UI', -apple-system, 'Helvetica Neue', Helvetica, Arial, 'Noto Sans', sans-serif";
const MONO = "ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace";

type Attributes = Readonly<Record<string, string | number | undefined>>;
const written = (attributes: Attributes): string =>
  Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${typeof value === "number" ? n(value) : esc(value!)}"`)
    .join("");

export const tag = (name: string, attributes: Attributes, inside = ""): string => (inside ? `<${name}${written(attributes)}>${inside}</${name}>` : `<${name}${written(attributes)}/>`);

function span(run: Run, palette: Palette): string {
  const look = { "font-weight": run.bold ? "bold" : undefined, "font-style": run.italic ? "italic" : undefined, "font-family": run.code ? MONO : undefined, fill: run.link ? palette.accent : undefined };
  return Object.values(look).some(Boolean) ? tag("tspan", look, esc(run.text)) : esc(run.text);
}

/** One line of words; `y` is its top. */
export function textLine(line: TextLine, x: number, y: number, palette: Palette, look: { fill?: string; middle?: boolean; weight?: string } = {}): string {
  const base = y + line.height / 2 + line.size * 0.35;
  const fill = line.done ? palette.muted : (look.fill ?? palette.ink);
  const words = line.runs.map((run) => span(run, palette)).join("");
  const at = { y: base, "font-size": line.size, fill };
  const mark = line.mark ? tag("text", { x, ...at }, esc(line.mark)) : "";
  if (!words) return mark;
  return mark + tag("text", { x: x + (look.middle ? 0 : line.indent), ...at, "font-weight": look.weight, "text-anchor": look.middle ? "middle" : undefined, "text-decoration": line.done ? "line-through" : undefined, "xml:space": "preserve" }, words);
}

/** Lines under each other from `y` down; a quote has its bar at the left. */
export function textBlock(lines: readonly TextLine[], x: number, y: number, palette: Palette, look: { fill?: string; middle?: boolean; bar?: string } = {}): string {
  let top = y;
  let out = "";
  for (const line of lines) {
    if (line.quote && !look.middle) out += tag("rect", { x, y: top, width: 3, height: line.height, fill: look.bar ?? palette.line });
    out += textLine(line, x, top, palette, look);
    top += line.height;
  }
  return out;
}
