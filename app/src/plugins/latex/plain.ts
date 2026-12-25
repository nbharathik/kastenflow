// The common things TeX complains about, each in one plain sentence that says
// what to do. TeX's own words stay beside it: they are what a search finds.

import type { Diagnostic } from "./types";

/** The last command before the place TeX stopped at: `l.12 \sectoin` names it. */
const commandIn = (context: string | null | undefined): string | undefined => context?.split("\n")[0]?.match(/\\(?:[a-zA-Z@]+|.)/g)?.at(-1);

type Say = (found: RegExpMatchArray, d: Diagnostic) => string;

const KNOWN: readonly [RegExp, Say][] = [
  [/^Undefined control sequence/, (_, d) => `LaTeX does not know ${commandIn(d.context) ?? "a command on this line"}. Check its spelling, or load the package it comes from.`],
  [/^Environment (\S+) undefined/, ([, name]) => `LaTeX does not know the environment “${name}”. Check its spelling, or load the package it comes from.`],
  [/^Missing \$ inserted/, () => "Something here only works in maths. Put it between $ signs, or write \\_ and \\^ for a plain _ or ^."],
  [/^Extra \}, or forgotten \$/, () => "There is one } too many here, or a $ is missing before it."],
  [/^(Missing \} inserted|File ended while scanning|Runaway argument|Paragraph ended before)/, () => "A { is opened and not closed. Look for the missing } on this line or above it."],
  [/^Too many \}'s/, () => "There is one } too many here."],
  [/^Misplaced alignment tab character/, () => "An & only works in a table. Write \\& for a plain one."],
  [/^Extra alignment tab/, () => "This row of the table has more cells than the table has columns."],
  [/^\\begin\{(.+?)\}.*ended by \\end\{(.+?)\}/, ([, open, close]) => `“${open}” is begun and “${close}” is ended. Each \\begin needs an \\end of the same name.`],
  [/^Missing \\begin\{document\}/, () => "There is text before \\begin{document}. Move it below that line."],
  [/^Something's wrong--perhaps a missing \\item/, () => "A list has text before its first \\item."],
  [/^There's no line here to end/, () => "A \\\\ stands where there is no line to break. Leave an empty line instead."],
  [/^File [`'](.+?\.(?:sty|cls))' not found/, ([, file]) => `The package ${file} is not installed. Check its name, or install it.`],
  [/^(?:File [`'](.+?)' not found|I can't find file [`'](.+?)')/, ([, one, other]) => `There is no file “${one ?? other}” in this document's folder. Check its name.`],
  [/Citation [`'](.+?)'.* undefined/, ([, key]) => `“${key}” is not in the bibliography, so a ? stands in its place.`],
  [/Reference [`'](.+?)'.* undefined/, ([, label]) => `No \\label is called “${label}”, so ?? stands in its place.`],
  [/^Overfull \\hbox \((\d+)(?:\.\d+)?pt too wide\)/, ([, points]) => `A line sticks out into the margin by about ${points} points.`],
  [/^Underfull \\hbox/, () => "A line has wide gaps between its words."],
  [/^Missing character: There is no (\S+) in font/, ([, character]) => `This font has no “${character}”, so it is left out of the PDF.`],
];

/** What `d` means and what to do, or null when TeX's words are all there is to say. */
export function plainly(d: Diagnostic): string | null {
  for (const [says, sentence] of KNOWN) {
    const found = d.message.match(says);
    if (found) return sentence(found, d);
  }
  return null;
}
