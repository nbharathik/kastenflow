import type { Element } from "@kasten-slides/wasm";

import { describe, textOf } from "../panels/format/values.ts";

/** The most a line said aloud may hold. */
const MAX = 80;

/** The first line of words an object holds, or "" when it holds none. */
function wordsOf(element: Element): string {
  const paragraphs = textOf(element)?.paragraphs ?? [];
  for (const paragraph of paragraphs) {
    const line = paragraph.runs.map((run) => run.t).join("").split("\n")[0]?.trim();
    if (line) return line;
  }
  return "";
}

/** What is said when Tab reaches an object: "Text box 2 of 5: Quarterly results" (the kind, its place, then its words when it has any). */
export function selectionLine(element: Element, place: number, count: number): string {
  const head = `${describe([element])} ${place} of ${count}`;
  const words = wordsOf(element);
  if (!words) return head;
  const room = MAX - head.length - 2;
  if (room < 2) return head;
  return `${head}: ${words.length > room ? `${words.slice(0, room - 1).trimEnd()}…` : words}`;
}

/** What is said when things came to the slide or went from it, by hand or by undo. Nothing when some took the place of others (a group, a thing turned into another). */
export function changedLine(before: readonly Element[], after: readonly Element[]): string {
  const gone = before.filter((element) => !after.some(({ id }) => id === element.id));
  const come = after.filter((element) => !before.some(({ id }) => id === element.id));
  if ((gone.length === 0) === (come.length === 0)) return "";
  return gone.length > 0 ? `${describe(gone)} removed` : `${describe(come)} added`;
}

/** What is said once arrow keys have moved things: "Text box moved to 120, 80", or for several the top left corner of them all. Nothing when none has a place. */
export function movedLine(elements: readonly Element[], boxOf: (element: Element) => { x: number; y: number } | null): string {
  const boxes = elements.flatMap((element) => boxOf(element) ?? []);
  if (boxes.length === 0) return "";
  const x = Math.round(Math.min(...boxes.map((box) => box.x)));
  const y = Math.round(Math.min(...boxes.map((box) => box.y)));
  return `${describe(elements)} moved to ${x}, ${y}`;
}
