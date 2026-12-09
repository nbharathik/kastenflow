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
