// A board, a section of it or what is picked, drawn as one SVG from what the
// board says: not a photograph of the window, so what is out of view and
// folded away far off is as sharp as the rest. Nothing in it runs or is
// fetched: pictures are inside it as data.

import { getBezierPath, getSmoothStepPath, getStraightPath, Position } from "@xyflow/react";

import type { BoardEdge, BoardNode, BoardSide } from "../../../../../lib/vault/types";
import { edgeSides, flowKind } from "../../model/flow";
import { shownRect, type Rect } from "../../model/geometry";
import { outlinePath, strokeBox, strokePath } from "../../nodes/outlines";
import { mix, paint, type Look } from "./look";
import { fitting, FONT, markdownLines, wrap, type Line, type Measure } from "./words";

/** What the board shows of a file that the board itself does not say. */
export interface Shown {
  title: string;
  excerpt?: string;
  /** The picture as a `data:` address. */
  image?: string;
}

export interface Scene {
  /** In the order they are drawn: what is under comes first. */
  nodes: readonly BoardNode[];
  edges: readonly BoardEdge[];
  /** The part of the board the picture shows. */
  frame: Rect;
  shown: ReadonlyMap<string, Shown>;
}

const escape = (text: string) =>
  // A control character is not allowed in XML at all, not even escaped.
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const n = (value: number) => Math.round(value * 100) / 100;

interface Box extends Rect {
  fill: string;
  stroke: string;
  radius: number;
}

const box = (b: Box) => `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.width)}" height="${n(b.height)}" rx="${b.radius}" fill="${b.fill}" stroke="${b.stroke}"/>`;

/** Lines of text from `x`, `y` down; around `x` when centred. */
function text(lines: readonly Line[], x: number, y: number, look: Look, centred = false): string {
  return lines
    .filter((line) => line.text)
    .map((line) => `<text x="${n(x)}" y="${n(y + line.top + line.height / 2 + line.size * 0.35)}" font-size="${line.size}"${line.bold ? ' font-weight="600"' : ""}${centred ? ' text-anchor="middle"' : ""} fill="${line.muted ? look.muted : look.ink}">${escape(line.text)}</text>`)
    .join("");
}

const block = (words: readonly string[], size: number, height: number, bold: boolean, top = 0, muted = false): Line[] => words.map((line, i) => ({ text: line, size, bold, muted, height, top: top + i * height }));

const PAD = 14;

/** A title of at most two lines with some words under it: a card, a link, a file. */
function card(node: BoardNode, r: Rect, title: string, under: string, look: Look, measure: Measure): string {
  const colour = paint(look, node.color);
  const width = r.width - 2 * PAD;
  const one = node.size === "title" || r.height < 60;
  const heads = fitting(block(wrap(title, width, 16, true, measure), 16, 22, true), one ? 22 : 44);
  const headed = heads.length * 22;
  const below = one || !under ? [] : fitting(block(under.split(/\r?\n/).flatMap((line) => wrap(line, width, 13, false, measure)), 13, 19.5, false, 0, true), r.height - headed - 30);
  const at = one ? r.y + (r.height - 22) / 2 : r.y + 12;
  return (
    box({ ...r, radius: 12, fill: colour ? mix(colour, look.card, 0.08) : look.card, stroke: colour ? mix(colour, look.line, 0.32) : look.line }) +
    text(heads, r.x + PAD, at, look) +
    (r.height - headed - 30 >= 19 ? text(below, r.x + PAD, at + headed + 6, look) : "")
  );
}

/** How much of a shape's width its label may take, as on the board. */
const LABEL_SHARE: Partial<Record<string, number>> = { diamond: 0.56, ellipse: 0.68, triangle: 0.52 };

function shape(node: BoardNode, r: Rect, look: Look, measure: Measure): string {
  const colour = paint(look, node.color);
  const kind = node.shape ?? "rect";
  const share = LABEL_SHARE[kind];
  const lines = fitting(markdownLines(node.text ?? "", share ? r.width * share : r.width - 2 * PAD, measure), r.height - 12);
  const tall = lines.reduce((most, line) => Math.max(most, line.top + line.height), 0);
  const drop = kind === "triangle" ? r.height * 0.14 : kind === "cylinder" ? 6 : 0;
  return (
    `<path transform="translate(${n(r.x)} ${n(r.y)})" d="${outlinePath(kind, r.width, r.height, 1.5)}" fill="${colour ? mix(colour, look.card, 0.17) : look.card}" stroke="${colour ? mix(colour, look.ink, 0.8) : mix(look.ink, look.card, 0.55)}" stroke-width="1.5" stroke-linejoin="round"/>` +
    text(lines, r.x + r.width / 2, r.y + (r.height - tall) / 2 + drop, look, true)
  );
}

function drawing(node: BoardNode, r: Rect, look: Look): string {
  if (!node.draw) return "";
  const drawn = strokeBox(node.draw);
  return `<path transform="translate(${n(r.x)} ${n(r.y)}) scale(${r.width / drawn.width} ${r.height / drawn.height})" d="${strokePath(drawn.points)}" fill="none" stroke="${paint(look, node.color) ?? look.ink}" stroke-width="${node.draw.size}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
}

function section(node: BoardNode, r: Rect, look: Look, measure: Measure): string {
  const colour = paint(look, node.color);
  const base = colour ?? look.ink;
  const name = fitting(block(wrap(node.label || "Section", r.width - 40, 13, true, measure), 13, 26, true), 26);
  return (
    box({ ...r, radius: 16, fill: node.collapsed ? look.card : mix(base, look.paper, colour ? 0.07 : 0.035), stroke: mix(base, look.paper, colour ? 0.26 : 0.11) }) + text(name, r.x + 16, r.y + 7, look)
  );
}

function sticky(node: BoardNode, r: Rect, look: Look, measure: Measure): string {
  const colour = paint(look, node.color);
  return (
    box({ ...r, radius: 12, fill: colour ? mix(colour, look.card, 0.14) : mix(look.ink, look.card, 0.08), stroke: colour ? mix(colour, look.card, 0.3) : look.line }) +
    text(fitting(markdownLines(node.text ?? "", r.width - 2 * PAD, measure), r.height - 24), r.x + PAD, r.y + 12, look)
  );
}

function thing(node: BoardNode, scene: Scene, look: Look, measure: Measure): string {
  const r = shownRect(node);
  const known = scene.shown.get(node.id);
  switch (flowKind(node)) {
    case "sticky":
      return sticky(node, r, look, measure);
    case "shape":
      return shape(node, r, look, measure);
    case "drawing":
      return drawing(node, r, look);
    case "section":
      return section(node, r, look, measure);
    case "link":
      return card(node, r, known?.title ?? node.url ?? "", node.url ?? "", look, measure);
    default:
      if (known?.image) return `<image x="${n(r.x)}" y="${n(r.y)}" width="${n(r.width)}" height="${n(r.height)}" preserveAspectRatio="xMidYMid meet" href="${known.image}"/>`;
      return card(node, r, known?.title ?? node.title ?? node.file ?? "", known?.excerpt ?? "", look, measure);
  }
}

const POSITION: Record<BoardSide, Position> = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left };

/** The middle of a side of a thing, where a connection ends. */
function sideAt(r: Rect, side: BoardSide): { x: number; y: number } {
  if (side === "left" || side === "right") return { x: side === "left" ? r.x : r.x + r.width, y: r.y + r.height / 2 };
  return { x: r.x + r.width / 2, y: side === "top" ? r.y : r.y + r.height };
}

const markOf = (colour: string) => `arrow-${colour.slice(1)}`;

function connection(edge: BoardEdge, nodes: ReadonlyMap<string, BoardNode>, look: Look, measure: Measure): string {
  const from = nodes.get(edge.from);
  const to = nodes.get(edge.to);
  if (!from || !to) return "";
  const [a, b] = edgeSides(edge, from, to);
  const start = sideAt(shownRect(from), a);
  const end = sideAt(shownRect(to), b);
  const ends = { sourceX: start.x, sourceY: start.y, sourcePosition: POSITION[a], targetX: end.x, targetY: end.y, targetPosition: POSITION[b] };
  // The board's own three ways to draw a line (edges/BoardEdge.tsx).
  const [path, x, y] = edge.line === "straight" ? getStraightPath(ends) : edge.line === "elbow" ? getSmoothStepPath({ ...ends, borderRadius: 10, offset: 24 }) : getBezierPath({ ...ends, curvature: 0.3 });
  const colour = lineColour(edge, look);
  const mark = `url(#${markOf(colour)})`;
  const line = `<path d="${path}" fill="none" stroke="${colour}" stroke-width="1.6"${edge.dash ? ' stroke-dasharray="7 6"' : ""}${edge.fromEnd === "arrow" ? ` marker-start="${mark}"` : ""}${(edge.toEnd ?? "arrow") === "arrow" ? ` marker-end="${mark}"` : ""}/>`;
  if (!edge.label) return line;
  const width = measure(edge.label, 12, false) + 16;
  return line + box({ x: x - width / 2, y: y - 11, width, height: 22, radius: 6, fill: look.card, stroke: paint(look, edge.color) ?? look.line }) + text(block([edge.label], 12, 22, false), x, y - 11, look, true);
}

const lineColour = (edge: BoardEdge, look: Look) => paint(look, edge.color) ?? mix(look.ink, look.paper, 0.45);

/** The scene as SVG text. */
export function drawBoard(scene: Scene, look: Look, measure: Measure): string {
  const { frame } = scene;
  const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
  const colours = [...new Set(scene.edges.map((edge) => lineColour(edge, look)))];
  const marks = colours.map((colour) => `<marker id="${markOf(colour)}" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 1.5 1.5 L 11 6 L 1.5 10.5 z" fill="${colour}"/></marker>`);
  const draw = (some: readonly BoardNode[]) => some.map((node) => thing(node, scene, look, measure)).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(frame.width)}" height="${n(frame.height)}" viewBox="${n(frame.x)} ${n(frame.y)} ${n(frame.width)} ${n(frame.height)}" font-family="${escape(FONT)}">` +
    `<defs>${marks.join("")}</defs>` +
    `<rect x="${n(frame.x)}" y="${n(frame.y)}" width="${n(frame.width)}" height="${n(frame.height)}" fill="${look.paper}"/>` +
    // Sections, then connections, then everything else: as the board stacks them.
    draw(scene.nodes.filter((node) => node.kind === "group")) +
    scene.edges.map((edge) => connection(edge, nodes, look, measure)).join("") +
    draw(scene.nodes.filter((node) => node.kind !== "group")) +
    "</svg>"
  );
}
