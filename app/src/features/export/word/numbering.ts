// The numbers and points of the file's lists, as Word's own. Points share one definition; every numbered list has one of its own, so
// each begins where the page says and none goes on from another.

import { el, textPart, val } from "./xml";

/** The deepest level of a list Word knows, from 0. */
export const LAST_LEVEL = 8;
/** How far a level's words stand from its point. */
export const STEP = 360;

const POINTS = ["•", "◦", "▪"];
const COUNTS = ["decimal", "lowerLetter", "lowerRoman"];

const POINT_LIST = 1;

function definition(id: number, start: number, level: (i: number) => { count: string; text: string }): string {
  const levels = Array.from({ length: LAST_LEVEL + 1 }, (_, i) => {
    const { count, text } = level(i);
    const place = el("w:pPr", null, el("w:ind", { "w:left": STEP * (i + 1), "w:hanging": STEP }));
    return el("w:lvl", { "w:ilvl": i }, val("w:start", start) + val("w:numFmt", count) + val("w:lvlText", text) + val("w:lvlJc", "left") + place);
  });
  // Word takes two definitions with one of these numbers for the same list.
  const own = (0x4b000000 + id).toString(16).toUpperCase();
  return el("w:abstractNum", { "w:abstractNumId": id }, val("w:nsid", own) + val("w:multiLevelType", "hybridMultilevel") + val("w:tmpl", own) + levels.join(""));
}

export class Numbering {
  private readonly starts: number[] = [];

  /** The number of the list that all points belong to. */
  readonly points = POINT_LIST;

  /** A new numbered list that begins at `start`. */
  numbered(start: number): number {
    // Word counts from 0 to 32767.
    this.starts.push(Math.min(Math.max(Math.trunc(start) || 0, 0), 32_000));
    return POINT_LIST + this.starts.length;
  }

  xml(): string {
    const points = definition(POINT_LIST, 1, (i) => ({ count: "bullet", text: POINTS[i % POINTS.length]! }));
    const counted = this.starts.map((start, n) => definition(POINT_LIST + 1 + n, start, (i) => ({ count: COUNTS[i % COUNTS.length]!, text: `%${i + 1}.` })));
    const all = [points, ...counted];
    return textPart("w:numbering", all.join("") + all.map((_, i) => el("w:num", { "w:numId": POINT_LIST + i }, val("w:abstractNumId", POINT_LIST + i))).join(""));
  }
}
