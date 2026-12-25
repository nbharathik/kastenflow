// The words of a formula: their characters, their letters' style, their colour and the space between them.

import { val } from "./xml";

/** The text of an element without the signs that are only there for a voice that reads it, and without the spaces of negative width. */
export const wordOf = (node: Element): string => (node.textContent ?? "").replace(/[\u2061-\u2064]/g, "");

const VARIANTS: Record<string, [script: string, style: string]> = {
  normal: ["", "p"],
  bold: ["", "b"],
  italic: ["", "i"],
  "bold-italic": ["", "bi"],
  "double-struck": ["double-struck", "p"],
  script: ["script", "p"],
  "bold-script": ["script", "b"],
  fraktur: ["fraktur", "p"],
  "bold-fraktur": ["fraktur", "b"],
  "sans-serif": ["sans-serif", "p"],
  "bold-sans-serif": ["sans-serif", "b"],
  "sans-serif-italic": ["sans-serif", "i"],
  "sans-serif-bold-italic": ["sans-serif", "bi"],
  monospace: ["monospace", "p"],
};

/** The settings of a run (the inside of `m:rPr`) for an element's letters. */
export function fontOf(node: Element): string {
  const named = VARIANTS[node.getAttribute("mathvariant") ?? ""];
  if (named) return (named[0] ? val("m:scr", named[0]) : "") + val("m:sty", named[1]);
  // Words are upright, and so is a name of several letters; one letter leans, as Word writes it by itself.
  if (node.localName === "mtext") return val("m:nor", 1);
  return node.localName === "mi" && [...wordOf(node)].length > 1 ? val("m:sty", "p") : "";
}

/** The colours people write by name. */
const NAMED: Record<string, string> = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", cyan: "00FFFF", magenta: "FF00FF", yellow: "FFFF00", orange: "FFA500", purple: "800080", brown: "A52A2A", pink: "FFC0CB", gray: "808080", grey: "808080", teal: "008080", violet: "EE82EE", lime: "00FF00", olive: "808000", navy: "000080", maroon: "800000" };

export function colorOf(node: Element): string | null {
  const color = node.getAttribute("mathcolor")?.toLowerCase() ?? "";
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(color);
  if (short) return short.slice(1).map((c) => c + c).join("").toUpperCase();
  return /^#[0-9a-f]{6}$/.test(color) ? color.slice(1).toUpperCase() : (NAMED[color] ?? null);
}

/** Spaces by their width in em, widest first. */
const SPACES: [number, string][] = [
  [1, "\u2003"],
  [0.5, "\u2002"],
  [0.25, "\u2005"],
  [0.16, "\u2009"],
];

/** A width as space characters; "" for none, and for a negative one, which Word does not have. */
export function spaceOf(width: string): string {
  let em = /^-?[\d.]+em$/.test(width) ? Math.min(parseFloat(width), 12) : 0;
  let out = "";
  for (const [size, space] of SPACES) for (; em >= size - 0.01; em -= size) out += space;
  return out;
}
