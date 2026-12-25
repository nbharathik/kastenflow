// The elements a person picked as pieces to tidy up: which of them can be moved, what size each may take, and how much room its words need.

import { turnedBounds } from "@kasten-slides/canvas";
import type { Element, Text, Theme, Transform } from "@kasten-slides/wasm";

import { ptToPx } from "../../text/css.ts";
import { resolveStyle } from "../../text/index.ts";
import { type Box, placeholderOf } from "../../theme/index.ts";
import type { EditorSession } from "../session/session.ts";
import { wordsBox } from "../words-box.ts";
import { type Piece, type Tidied, tidyUp } from "./tidy-up.ts";

/** A box as tall as words could ever need, for asking how tall they are. */
const TALL = 1e6;
/** The width of a letter as a share of its size, on the wide side. */
const LETTER = 0.6;
/** The part of a round or pointed shape its words have, across. */
const INSIDE = 0.7;
const SQUARE = new Set(["rect", "roundRect"]);

/** The elements that can be tidied: a connector follows what it joins, and a locked element stays where it is. */
export const tidiable = (elements: readonly Element[]): Element[] => elements.filter((element) => !element.locked && element.type !== "connector");

const wordsOf = (element: Element): Text | null => {
  const text = element.type === "text" || element.type === "shape" ? element.text : null;
  return text?.paragraphs.some((paragraph) => paragraph.runs.some((run) => run.t.trim() !== "")) ? text : null;
};

/** Whether the words of `text` still have the room they need, or as much as they had, at another size. */
function fitsWords(theme: Theme, text: Text, slot: { style?: string | null }, box: Box, share: number, columns: number): (w: number, h: number) => boolean {
  const style = slot.style ?? "body";
  const tall = (w: number): number => wordsBox(theme, { x: 0, y: 0, w: (w * share) / columns, h: TALL }, text, slot).h / columns;
  const longest = Math.max(
    ...text.paragraphs.flatMap((paragraph) => paragraph.runs.map((run) => Math.max(...run.t.split(/\s+/).map((word) => [...word].length)) * LETTER * ptToPx(resolveStyle(theme, style, paragraph, run).size))),
  );
  const had = tall(box.w);
  return (w, h) => {
    const needs = tall(w);
    if (w < box.w && ((w * share) / columns < longest * 1.2 || text.wrap === false)) return false;
    // Words that ran over by this estimate already are no reason to stop, as long as they are given no less.
    return needs <= h || (needs <= had && h >= box.h);
  };
}

function pieceOf(session: EditorSession, element: Element): Piece | null {
  const box = session.elements.boxOf(element);
  if (!box) return null;
  const { theme } = session.deck;
  const turned = element.type !== "group" && ((element.rotation ?? 0) % 360 !== 0);
  if (turned) return { id: element.id, box: turnedBounds(box, element.rotation ?? 0), size: "fixed" };
  if (element.type === "image" || element.type === "video" || element.type === "embed" || element.type === "qr") return { id: element.id, box, size: "ratio" };
  if (element.type !== "text" && element.type !== "shape" && element.type !== "chart") return { id: element.id, box, size: "fixed" };
  const text = wordsOf(element);
  const plain = element.type !== "shape" || SQUARE.has(element.shape);
  const slot = placeholderOf(theme, session.slide.layout, element) ?? {};
  const columns = element.type === "text" ? Math.max(1, element.columns ?? 1) : 1;
  return {
    id: element.id,
    box,
    // A circle stays a circle.
    size: !plain && Math.abs(box.w - box.h) < 0.5 ? "ratio" : "free",
    ...(text?.fit === "resize" ? { keep: { h: true } } : {}),
    ...(text ? { fits: fitsWords(theme, text, slot, box, plain ? 1 : INSIDE, columns) } : {}),
  };
}

/** What tidying the picked elements comes to: the changes to make (none when all is tidy), or null when they stand in no order there is room for. */
export function tidyPicked(session: EditorSession): { kind: Tidied["kind"]; items: Transform[] } | null {
  const pieces = tidiable(session.elements.find()).flatMap((element) => pieceOf(session, element) ?? []);
  const tidied = tidyUp(pieces, session.deck.size);
  if (!tidied) return null;
  if (!tidied.moved) return { kind: tidied.kind, items: [] };
  const items = pieces.flatMap((piece, i): Transform[] => {
    const { box, id } = piece;
    const to = tidied.boxes[i]!;
    if ((["x", "y", "w", "h"] as const).every((side) => Math.abs(to[side] - box[side]) < 0.01)) return [];
    if (piece.size !== "fixed") return [{ id, ...to }];
    // What keeps its size is moved by as much as the box round it, so a turned element keeps its angle and its own box.
    const own = session.elements.boxOf(session.elements.find([id])[0]!)!;
    return [{ id, x: Math.round((own.x + to.x - box.x) * 100) / 100, y: Math.round((own.y + to.y - box.y) * 100) / 100 }];
  });
  return { kind: tidied.kind, items };
}
