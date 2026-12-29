// What a model wrote, read as the program of an animation: from a code block or from plain text, with what the program says of itself.

/** An answer that is no program, said to the person as it stands. */
export class NoProgram extends Error {}

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^\n]*$/;
/** What every program calls at least one of. */
const CALLS = /\b(?:title|description|play|step|draw|always|simulate|circle|rect|text|axes|slider)\s*\(/;

export const CUT_OFF = "The answer ended before the program was whole. Ask for something smaller, or use a model that can answer at more length.";

/** The longest of the code blocks in `text`; `open` when the last one never ends. */
function blocksIn(text: string): { code: string | null; open: boolean } {
  let best: string | null = null;
  let within: { mark: string; lines: string[] } | null = null;
  for (const line of text.split("\n")) {
    const fence = FENCE.exec(line);
    if (!within) {
      if (fence) within = { mark: fence[1]!, lines: [] };
    } else if (fence && !fence[2] && fence[1]![0] === within.mark[0] && fence[1]!.length >= within.mark.length) {
      const code = within.lines.join("\n");
      if (best === null || code.length > best.length) best = code;
      within = null;
    } else within.lines.push(line);
  }
  return { code: best, open: within !== null };
}

/** The program in an answer. Throws a `NoProgram` in plain words when there is none, or only a part of one. */
export function programIn(answer: string, cutOff = false): string {
  const text = answer.replace(/\r\n?/g, "\n");
  const { code, open } = blocksIn(text);
  if (cutOff || open) throw new NoProgram(CUT_OFF);
  const program = (code ?? text).replace(/^\n+/, "").trimEnd();
  if (!CALLS.test(program)) throw new NoProgram("The model answered without a program. Try again, or ask in other words.");
  return `${program}\n`;
}

const ESCAPES: Record<string, string> = { n: " ", r: " ", t: " " };

/** The words given to the first `name("…")` of a program; null when they are missing or worked out by the program. */
function wordsOf(code: string, name: string): string | null {
  const found = new RegExp(String.raw`(?:^|[\n;])[ \t]*${name}\(\s*(["'\`])((?:\\[\s\S]|(?!\1)[^\\])*)\1`).exec(code);
  if (!found || (found[1] === "`" && /(?<!\\)\$\{/.test(found[2]!))) return null;
  const words = found[2]!
    .replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})/gi, (whole, long?: string, short?: string) => {
      const point = Number.parseInt((long ?? short)!, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    })
    .replace(/\\([\s\S])/g, (_, letter: string) => ESCAPES[letter] ?? letter)
    .replace(/\s+/g, " ")
    .trim();
  return words || null;
}

/** What a program calls itself and says it shows. */
export const saidBy = (code: string): { title: string | null; description: string | null } => ({
  title: wordsOf(code, "title")?.slice(0, 200) ?? null,
  description: wordsOf(code, "description"),
});

/** A title made of what was asked for, for a program that gives itself none. */
export function titleFrom(words: string): string {
  const line = words.replace(/\s+/g, " ").trim();
  const short = line.length > 60 ? `${line.slice(0, 58).trimEnd()}…` : line;
  return short ? short.charAt(0).toUpperCase() + short.slice(1) : "Animation";
}
