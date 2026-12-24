// How much of a slot its words take. A slot of a layout is as big as the layout made it, however little is written in it, so what is put
// on the slide goes beside or under the words and not only outside the slot. The widths of the letters are guessed on the wide side: a
// little room lost is better than something on the words.

import type { Paragraph, Text, Theme } from "@kasten-slides/wasm";

import { ptToPx } from "../text/css.ts";
import { DEFAULT_INSETS, LINE_BREAK, LIST_INDENT, LIST_STEP, resolveStyle } from "../text/index.ts";
import type { Box } from "../theme/index.ts";

/** The width of a letter as a share of the type size: of the scripts written in letters, and of those written in signs as wide as they are tall. */
const LETTER = 0.6;
const SIGN = 1.05;
/** The height of a line, with the room most themes leave between paragraphs. */
const LINE = 1.35;
const widthOf = (words: string, size: number): number => [...words].reduce((sum, char) => sum + (char > "\u2e7f" ? SIGN : LETTER) * size, 0);

/** The room the words of a text take in a box of this width, at its top left: how wide the longest line is and how tall all of them are. */
function extent(theme: Theme, text: Pick<Text, "paragraphs">, baseStyle: string, width: number): { w: number; h: number } {
  let w = 0;
  let h = 0;
  for (const paragraph of text.paragraphs) {
    const indent = paragraph.list ? LIST_INDENT + LIST_STEP * (paragraph.level ?? 0) : (paragraph.marginLeft ?? 0);
    const room = Math.max(width - indent, 1);
    const runs = paragraph.runs.length > 0 ? paragraph.runs : [{ t: "" }];
    const size = ptToPx(Math.max(...runs.map((run) => resolveStyle(theme, baseStyle, paragraph, run).size)));
    for (const line of runs.map((run) => run.t).join("").split(LINE_BREAK)) {
      const long = widthOf(line, size);
      w = Math.max(w, indent + Math.min(long, room));
      h += Math.max(1, Math.ceil(long / room)) * size * LINE * Math.max(1, paragraph.lineSpacing ?? 1);
    }
  }
  return { w, h };
}

/** The part of `box` that the words of a text box cover, as far as can be told without drawing them. */
export function wordsBox(theme: Theme, box: Box, text: Pick<Text, "paragraphs" | "insets" | "valign">, slot: { style?: string | null; valign?: string | null }): Box {
  const insets = text.insets ?? DEFAULT_INSETS;
  const style = slot.style ?? "body";
  const inner = Math.max(box.w - insets.left - insets.right, 1);
  const words = extent(theme, text, style, inner);
  const h = Math.min(words.h + insets.top + insets.bottom, box.h);
  const left = text.paragraphs.every((paragraph: Paragraph) => paragraph.align == null || paragraph.align === "left");
  // Words that are centred or set to the right can be anywhere across the box.
  const w = left ? Math.min(words.w + insets.left + insets.right, box.w) : box.w;
  const valign = text.valign ?? slot.valign ?? "top";
  const y = valign === "bottom" ? box.y + box.h - h : valign === "middle" ? box.y + (box.h - h) / 2 : box.y;
  return { x: box.x, y, w, h };
}
