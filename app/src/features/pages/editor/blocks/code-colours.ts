// The colours of the words in a code block. CodeMirror's own are fixed and made
// for a white page (dark blue on black in the dark theme). These take the page's
// colour tokens, so they read in light and dark and change with the theme.

import { defaultHighlightStyle, HighlightStyle, syntaxHighlighting, type TagStyle } from "@codemirror/language";
import type { Extension } from "@codemirror/state";

/** A page colour, drawn a little towards the ink so that it reads at 4.5:1 on the code's card. */
const tone = (name: string) => `color-mix(in srgb, var(--notion-${name}) 80%, var(--color-ink))`;

/** Each of CodeMirror's colours, by what it marks, in the page's own. */
const COLOURS: Record<string, string> = {
  "#404740": "var(--color-muted)", // meta
  "#708": tone("purple"), // keywords
  "#219": tone("brown"), // true, false, labels, addresses
  "#164": tone("brown"), // numbers
  "#a11": tone("green"), // strings
  "#e40": tone("red"), // patterns and escapes
  "#00f": tone("blue"), // names being defined
  "#30a": "var(--color-ink)", // local names
  "#085": tone("blue"), // types
  "#167": tone("blue"), // classes
  "#256": tone("purple"), // macros
  "#00c": tone("blue"), // properties being defined
  "#940": "var(--color-faint)", // comments
  "#f00": "var(--color-danger)", // mistakes
};

export function pageStyle(style: TagStyle): TagStyle {
  const { color } = style as { color?: string };
  if (color === undefined) return style;
  return { ...style, color: COLOURS[color] ?? "var(--color-ink)", ...(color === "#940" ? { fontStyle: "italic" } : {}) };
}

export const codeColours: Extension = syntaxHighlighting(HighlightStyle.define(defaultHighlightStyle.specs.map(pageStyle)));
