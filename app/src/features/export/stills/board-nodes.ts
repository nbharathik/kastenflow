// Each kind of thing on a whiteboard drawn into its picture, as the board's own nodes look (`boards/canvas/nodes`). Pure: whatever has
// to be read (a note's text, a picture's bytes) comes along in `Seen`.

import { daysInWords } from "../../../lib/dates";
import type { BoardNode, NoteMeta } from "../../../lib/vault/types";
import { lineIcon, lineIconName } from "../../../ui/glyph";
import { ICONS, type IconPart } from "../../../ui/icons";
import { bounds, bottom, shownRect, type Rect } from "../../boards/canvas/model/geometry";
import { flowKind } from "../../boards/canvas/model/flow";
import { outlinePath, strokeBox, strokePath } from "../../boards/canvas/nodes/outlines";
import { iconOf, titleOf } from "../../workspace/names";
import { esc, mix, n, tag, textBlock, textLine, tintOf, type Palette } from "./board-paint";
import { fitted, heightOf, linesOf, widthOf, wrap, type TextLine } from "./board-text";
import { fileNameOf, stemOf } from "./parts";

/** What a node shows that is not on the board itself, by the node's id. */
export interface Seen {
  note?: NoteMeta;
  /** The whole note's Markdown, for a card that shows it all. */
  body?: string;
  /** A picture's address, as data. */
  picture?: string;
  /** What is on the board inside this one. */
  boxes?: (Rect & { kind: string; color?: string })[];
  title?: string;
}

export interface Drawing {
  palette: Palette;
  seen: ReadonlyMap<string, Seen>;
  /** How many things a folded section holds. */
  inside(section: BoardNode): number;
  /** Told of words that did not fit in their box. */
  cut(): void;
}

const PAD_X = 14;
const PAD_Y = 12;

const oneLine = (text: string, size: number, height: number, width: number, most: number): { lines: TextLine[]; cut: boolean } => {
  const all = wrap([{ text }], size, width).map((runs): TextLine => ({ runs, size, height, indent: 0 }));
  return fitted(all, height * most, width);
};

const box = (r: Rect, look: Parameters<typeof tag>[1]) => tag("rect", { x: r.x, y: r.y, width: Math.max(1, r.width), height: Math.max(1, r.height), rx: 8, ...look });

function frame(r: Rect, { palette }: Drawing, tint: string | undefined, gone = false, fill = palette.card): string {
  return box(r, { fill: tint ? mix(tint, palette.card, 0.08) : fill, stroke: tint ? mix(tint, palette.line, 0.32) : palette.line, "stroke-width": 1, "stroke-dasharray": gone ? "4 3" : undefined });
}

/** An icon as the card has it: one of the app's line icons, 20 pixels large, or the emoji a person chose. */
function sign(icon: string, x: number, y: number, color: string): string {
  const name = lineIconName(icon);
  if (!name) return tag("text", { x, y: y + 16.5, "font-size": 16 }, esc(icon));
  // A dot inside an icon is filled with its line's colour, which has no name in a picture on its own.
  const parts = (ICONS[name] as readonly IconPart[]).map(([kind, own]) => tag(kind, own.fill === "currentColor" ? { ...own, fill: color } : own));
  return tag("g", { transform: `translate(${n(x)} ${n(y + 2)}) scale(0.75)`, fill: "none", stroke: color, "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round" }, parts.join(""));
}

/** A head as every card has: an icon, and a bold title of at most `most` lines. Answers how far down it reaches. */
function head(r: Rect, drawing: Drawing, icon: string, title: string, most: number, top = r.y + PAD_Y): { svg: string; end: number } {
  const { palette } = drawing;
  const x = r.x + PAD_X;
  const lines = oneLine(title, 16, 22, (r.width - 2 * PAD_X - 28) / 1.06, most);
  if (lines.cut) drawing.cut();
  const svg = sign(icon, x, top, palette.muted) + lines.lines.map((line, i) => textLine(line, x + 28, top + i * 22, palette, { weight: "600" })).join("");
  return { svg, end: top + lines.lines.length * 22 };
}

function words(r: Rect, drawing: Drawing, top: number, text: string, room: number): string {
  const lines = fitted(wrap([{ text }], 13, r.width - 2 * PAD_X).map((runs): TextLine => ({ runs, size: 13, height: 19.5, indent: 0 })), room, r.width - 2 * PAD_X);
  return textBlock(lines.lines, r.x + PAD_X, top, drawing.palette, { fill: drawing.palette.muted });
}

function tags(r: Rect, drawing: Drawing, list: readonly string[]): string {
  const { palette } = drawing;
  let x = r.x + PAD_X;
  let out = "";
  for (const name of list.slice(0, 4)) {
    const width = widthOf(`#${name}`, 12) + 14;
    if (x + width > r.x + r.width - PAD_X) break;
    const y = bottom(r) - PAD_Y - 20;
    out += tag("rect", { x, y, width, height: 20, rx: 10, fill: mix(palette.accent, palette.card, 0.1) });
    out += tag("text", { x: x + width / 2, y: y + 14, "font-size": 12, "text-anchor": "middle", fill: mix(palette.accent, palette.ink, 0.8) }, esc(`#${name}`));
    x += width + 4;
  }
  return out;
}

function card(node: BoardNode, r: Rect, drawing: Drawing): string {
  const seen = drawing.seen.get(node.id);
  const note = seen?.note;
  const tint = tintOf(drawing.palette, node.color);
  if (!note) {
    const top = head(r, drawing, lineIcon("alert"), fileNameOf(node.file ?? "A note"), 2);
    return frame(r, drawing, undefined, true) + top.svg + words(r, drawing, top.end + 6, "This note is not in the vault any more.", bottom(r) - PAD_Y - top.end - 6);
  }
  if (node.size === "title") return frame(r, drawing, tint) + head(r, drawing, iconOf(note), titleOf(note), 1, r.y + (r.height - 22) / 2).svg;
  const top = head(r, drawing, iconOf(note), titleOf(note), 2);
  const out = frame(r, drawing, tint) + top.svg;
  const start = top.end + 6;
  if (node.size === "expanded" && seen.body) {
    const width = r.width - 2 * PAD_X;
    const lines = fitted(linesOf(seen.body.trim(), width), bottom(r) - PAD_Y - start, width);
    if (lines.cut) drawing.cut();
    return out + textBlock(lines.lines, r.x + PAD_X, start, drawing.palette);
  }
  const foot = note.tags.length > 0 ? 26 : 0;
  const room = bottom(r) - PAD_Y - foot - start;
  return out + (note.excerpt && room >= 19 ? words(r, drawing, start, daysInWords(note.excerpt, ""), room) : "") + (note.tags.length > 0 && room >= 0 ? tags(r, drawing, note.tags) : "");
}

function sticky(node: BoardNode, r: Rect, drawing: Drawing): string {
  const { palette } = drawing;
  const tint = tintOf(palette, node.color);
  const width = r.width - 2 * PAD_X;
  const lines = fitted(linesOf(node.text?.trim() ? node.text : "", width), r.height - 2 * PAD_Y + 4, width);
  if (lines.cut) drawing.cut();
  const ground = box(r, { fill: tint ? mix(tint, palette.card, 0.14) : mix(palette.ink, palette.card, 0.04), stroke: tint ? mix(tint, palette.board, 0.3) : palette.line, "stroke-width": 1 });
  return ground + textBlock(lines.lines, r.x + PAD_X, r.y + PAD_Y, palette, { bar: mix(tint ?? palette.ink, palette.card, 0.35) });
}

/** The room for words in a shape, in shares of its box: left and right, top, bottom. */
const ROOM: Record<string, [number, number, number]> = { diamond: [0.22, 0.18, 0.18], ellipse: [0.16, 0.12, 0.12], triangle: [0.24, 0.34, 0.06] };

function shape(node: BoardNode, r: Rect, drawing: Drawing): string {
  const { palette } = drawing;
  const tint = tintOf(palette, node.color);
  const outline = tag("path", {
    transform: `translate(${r.x} ${r.y})`,
    d: outlinePath(node.shape ?? "rect", r.width, r.height, 1.5),
    fill: tint ? mix(tint, palette.card, 0.17) : palette.card,
    stroke: tint ? mix(tint, palette.ink, 0.8) : mix(palette.ink, palette.board, 0.55),
    "stroke-width": 1.5,
    "stroke-linejoin": "round",
  });
  if (!node.text?.trim()) return outline;
  const [side, above, below] = ROOM[node.shape ?? "rect"] ?? [PAD_X / r.width, (node.shape === "cylinder" ? 22 : 10) / r.height, 10 / r.height];
  const width = r.width * (1 - 2 * side);
  const room = r.height * (1 - above - below);
  const lines = fitted(linesOf(node.text, width, 14, 1.4), room, width);
  if (lines.cut) drawing.cut();
  // Marks of a list stand at the left, which a centred line has not; they go into its words.
  const centred = lines.lines.map(({ mark, ...line }) => (mark ? { ...line, runs: [{ text: `${mark} ` }, ...line.runs] } : line));
  return outline + textBlock(centred, r.x + r.width / 2, r.y + r.height * above + (room - heightOf(centred)) / 2, palette, { middle: true });
}

function section(node: BoardNode, r: Rect, drawing: Drawing): string {
  const { palette } = drawing;
  const tint = tintOf(palette, node.color) ?? palette.ink;
  const own = node.color !== undefined && tint !== palette.ink;
  const count = node.collapsed ? drawing.inside(node) : 0;
  const text = `${node.label?.trim() || "Section"}${node.collapsed ? ` (${count} inside)` : ""}`;
  const width = Math.min(r.width - 20, widthOf(text, 13, { bold: true }) + 18);
  const label = oneLine(text, 13, 26, width - 14, 1);
  if (label.cut) drawing.cut();
  return (
    tag("rect", { x: r.x, y: r.y, width: r.width, height: r.height, rx: 12, fill: tint, "fill-opacity": own ? "0.07" : "0.035", stroke: tint, "stroke-opacity": own ? "0.35" : "0.2" }) +
    tag("rect", { x: r.x + 8, y: r.y + 7, width, height: 26, rx: 6, fill: tint, "fill-opacity": "0.08" }) +
    textLine(label.lines[0]!, r.x + 16, r.y + 7, palette, { weight: "600", fill: mix(tint, palette.ink, 0.7) })
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

function link(node: BoardNode, r: Rect, drawing: Drawing): string {
  const url = node.url ?? "";
  const top = head(r, drawing, lineIcon("globe"), hostOf(url), 2);
  return frame(r, drawing, tintOf(drawing.palette, node.color)) + top.svg + words(r, drawing, top.end + 4, url, bottom(r) - 8 - top.end - 4);
}

function nested(node: BoardNode, r: Rect, drawing: Drawing): string {
  const { palette } = drawing;
  const seen = drawing.seen.get(node.id);
  const top = head(r, drawing, lineIcon("board"), node.title ?? seen?.title ?? stemOf(node.file ?? "A whiteboard"), 1);
  const out = frame(r, drawing, tintOf(palette, node.color), node.missing, mix(palette.accent, palette.card, 0.04)) + top.svg;
  const room: Rect = { x: r.x + PAD_X, y: top.end + 6, width: r.width - 2 * PAD_X, height: bottom(r) - PAD_Y - top.end - 6 };
  if (node.missing) return out + words(r, drawing, room.y, "This board is not in the vault any more.", room.height);
  const all = seen?.boxes?.length ? bounds(seen.boxes) : null;
  if (!all || room.height < 20) return out;
  const by = Math.min(room.width / all.width, room.height / all.height, 1);
  const [dx, dy] = [room.x + (room.width - all.width * by) / 2 - all.x * by, room.y + (room.height - all.height * by) / 2 - all.y * by];
  const boxes = seen!.boxes!.map((b) => tag("rect", { x: b.x * by + dx, y: b.y * by + dy, width: Math.max(1, b.width * by), height: Math.max(1, b.height * by), rx: 2, fill: tintOf(palette, b.color) ?? palette.ink, "fill-opacity": b.kind === "group" ? "0.06" : "0.22" }));
  return out + boxes.join("");
}

function picture(node: BoardNode, r: Rect, drawing: Drawing, name: string): string {
  const address = drawing.seen.get(node.id)?.picture;
  if (address) return tag("image", { x: r.x, y: r.y, width: r.width, height: r.height, href: address, preserveAspectRatio: "xMidYMid meet" });
  const lines = oneLine(name, 13, 19.5, r.width - 24, Math.max(1, Math.floor((r.height - 24) / 19.5)));
  return box(r, { fill: drawing.palette.card, stroke: drawing.palette.line, "stroke-dasharray": "4 3" }) + textBlock(lines.lines, r.x + r.width / 2, r.y + (r.height - heightOf(lines.lines)) / 2, drawing.palette, { middle: true, fill: drawing.palette.muted });
}

function ink(node: BoardNode, r: Rect, { palette }: Drawing): string {
  const from = strokeBox(node.draw!);
  // The points go where the drawing was resized to, and its line keeps its width.
  const points = from.points.map(([x, y]) => [Math.round((r.x + (x * r.width) / from.width) * 10) / 10, Math.round((r.y + (y * r.height) / from.height) * 10) / 10] as const);
  return tag("path", { d: strokePath(points), fill: "none", stroke: tintOf(palette, node.color) ?? palette.ink, "stroke-width": node.draw!.size, "stroke-linecap": "round", "stroke-linejoin": "round" });
}

export function drawNode(node: BoardNode, drawing: Drawing): string {
  const r = shownRect(node);
  const file = node.file ?? "";
  switch (flowKind(node)) {
    case "card":
      return card(node, r, drawing);
    case "sticky":
      return sticky(node, r, drawing);
    case "shape":
      return shape(node, r, drawing);
    case "drawing":
      return ink(node, r, drawing);
    case "section":
      return section(node, r, drawing);
    case "link":
      return link(node, r, drawing);
    case "board":
      return nested(node, r, drawing);
    case "image":
      return picture(node, r, drawing, fileNameOf(file));
    case "diagram":
      return picture(node, r, drawing, stemOf(file).replace(/[-_]/g, " "));
    default: {
      const top = head(r, drawing, lineIcon("attach"), fileNameOf(file) || "A file", 2);
      return frame(r, drawing, tintOf(drawing.palette, node.color), node.missing) + top.svg + (node.missing ? words(r, drawing, top.end + 6, "This file is not in the vault any more.", bottom(r) - PAD_Y - top.end - 6) : "");
    }
  }
}
