// What TeX says, for people who do not know its words: the messages met most
// often, each in a short sentence that names the thing. Any other message is
// shown as TeX wrote it. The assistant is always given TeX's own words
// (fixable.ts), and they stand in the row's tooltip.

import type { Diagnostic } from "./types";

/** The command TeX stopped at: the last one on the line it printed. */
const stoppedAt = (context: string | null | undefined): string | null => /(\\(?:[A-Za-z@]+|[^A-Za-z\s]))\s*$/.exec(context?.split("\n")[0] ?? "")?.[1] ?? null;

const RULES: readonly [RegExp, (m: RegExpExecArray, d: Diagnostic) => string | null][] = [
  [
    /^Undefined control sequence/i,
    (_, d) => {
      const command = stoppedAt(d.context);
      return command && `LaTeX does not know ${command}: it is misspelt, or its package is not loaded`;
    },
  ],
  [/Environment (\S+) undefined/i, (m) => `LaTeX does not know the environment ${m[1]}: it is misspelt, or its package is not loaded`],
  [/^Missing \$ inserted/i, () => "Maths outside $…$: put $ on both sides of it"],
  [/\\begin\{([^}]+)\} on input line (\d+) ended by \\end\{([^}]+)\}/i, (m) => `\\begin{${m[1]}} on line ${m[2]} is closed by \\end{${m[3]}}`],
  [/^Paragraph ended before (\\\S+) was complete/i, (m) => `The braces after ${m[1]} are not closed`],
  [/^Extra \}, or forgotten/i, () => "One } too many, or a $ is missing before it"],
  [/^Missing \} inserted/i, () => "A } is missing"],
  [/File [`']([^`']+)' not found/i, (m) => `The file ${m[1]} was not found`],
  [/^Reference [`']([^`']+)'.* undefined/i, (m) => `No \\label{${m[1]}} for this reference`],
  [/(?:^|: )Citation [`']([^`']+)'.* undefined/i, (m) => `${m[1]} is not in the bibliography`],
  [/^Label [`']([^`']+)' multiply defined/i, (m) => `\\label{${m[1]}} is there more than once`],
  [/^Overfull \\hbox \(([\d.]+)pt too wide\)/i, (m) => `The text sticks ${Math.max(1, Math.round(Number(m[1])))} pt out into the margin`],
];

/** The problem in a short sentence. */
export function plainWords(d: Diagnostic): string {
  const message = d.message.replace(/^LaTeX (?:Error|Warning): /, "");
  for (const [pattern, say] of RULES) {
    const found = pattern.exec(message);
    const said = found && say(found, d);
    if (said) return said;
  }
  return d.message;
}
