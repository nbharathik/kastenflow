// What the row of tools shows at its width, and, for the row that follows what is selected, its groups in their order and how soon each
// goes into the more menu when the row is too narrow (see chrome/overflow.ts: 0 never goes; the larger the number, the sooner).

import type { Slot } from "../chrome/overflow.ts";
import type { BarMode } from "./useBarMode.ts";

export type GroupId = "history" | "insert" | "slide" | "font" | "marks" | "paragraph" | "shape" | "diagram" | "arrange";

export interface BarSlot extends Pick<Slot, "drop"> {
  id: GroupId;
}

/** The groups to show while the row follows what is picked, left to right. */
export function slotsFor(mode: Omit<BarMode, "selected">): BarSlot[] {
  const slots: BarSlot[] = [{ id: "history", drop: 0 }];
  if (mode.text) slots.push({ id: "font", drop: 0 }, { id: "marks", drop: 2 }, { id: "paragraph", drop: 3 });
  if (mode.shape) slots.push({ id: "shape", drop: 4 });
  if (mode.diagram) slots.push({ id: "diagram", drop: 5 });
  slots.push({ id: "arrange", drop: 6 });
  return slots;
}

/** What the row of words has room for: the tools with their words, the same as icons, or only the first few of them. */
export type RowRoom = "words" | "icons" | "few";

/** The widths, in pixels, under which the words go and under which most of the tools go into More. */
const WORDS_FROM = 1000;
const ALL_FROM = 520;

/** How the row stands at this width; one that is not known yet (nothing is laid out) has room for everything. */
export const rowRoom = (width: number): RowRoom => (width === 0 || width >= WORDS_FROM ? "words" : width >= ALL_FROM ? "icons" : "few");
