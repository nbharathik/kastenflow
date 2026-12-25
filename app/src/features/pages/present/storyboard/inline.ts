// The words of one line, with their marks, as a person edits them: Markdown in, runs of plain text with bold, italic, code and links out,
// and back. What this file has no picture for (a formula, a link to a page, a citation, HTML) stays in the text as it is written.

/** A run of words with the same marks. */
export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  /** Where the words lead. */
  link?: string;
}

/** Formulas, links to pages, citations, HTML and pictures: kept as written, and their signs are never taken for marks. */
const VERBATIM = String.raw`\$[^$\s](?:[^$]*[^$\s])?\$|\[\[[^\]]+\]\]|\[-?@[^\]]+\]|<[^<>\s][^<>]*>|!\[[^\]]*\]\([^)]*\)`;

type Mark = "bold" | "italic" | "strike";

interface Rule {
  find: RegExp;
  runs(found: RegExpExecArray, marks: Omit<Run, "text">): Run[];
}

const marked =
  (...names: Mark[]): Rule["runs"] =>
  (found, marks) =>
    read(found[1] ?? "", { ...marks, ...Object.fromEntries(names.map((name) => [name, true])) });

/** The first of these that begins earliest in the text is read; what begins at the same place goes by this order. */
const RULES: readonly Rule[] = [
  { find: /\\([!-/:-@[-`{-~])/, runs: (found, marks) => [{ text: found[1] ?? "", ...marks }] },
  { find: /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/, runs: (found, marks) => [{ text: (found[2] ?? "").replace(/^ (.*[^ ].*) $/, "$1"), ...marks, code: true }] },
  { find: new RegExp(VERBATIM), runs: (found, marks) => [{ text: found[0], ...marks }] },
  { find: /\[((?:\\.|[^[\]\\])+)\]\(((?:\\.|[^()\\]|\([^()]*\))*)\)/, runs: (found, marks) => read(found[1] ?? "", { ...marks, link: found[2] ?? "" }) },
  { find: /\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/, runs: marked("bold", "italic") },
  { find: /\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/, runs: marked("bold") },
  { find: /(?<!\w)__(?=\S)(.+?)(?<=\S)__(?!\w)/, runs: marked("bold") },
  { find: /\*(?=\S)(.+?)(?<=\S)\*/, runs: marked("italic") },
  { find: /(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)/, runs: marked("italic") },
  { find: /~~(?=\S)(.+?)(?<=\S)~~/, runs: marked("strike") },
];

function read(markdown: string, marks: Omit<Run, "text">): Run[] {
  const out: Run[] = [];
  let rest = markdown;
  while (rest !== "") {
    let first: { rule: Rule; found: RegExpExecArray } | null = null;
    for (const rule of RULES) {
      const found = rule.find.exec(rest);
      if (found && (first === null || found.index < first.found.index)) first = { rule, found };
    }
    if (!first) break;
    const { rule, found } = first;
    if (found.index > 0) out.push({ text: rest.slice(0, found.index), ...marks });
    out.push(...rule.runs(found, marks));
    rest = rest.slice(found.index + found[0].length);
  }
  if (rest !== "") out.push({ text: rest, ...marks });
  return out;
}

const sameMarks = (a: Run, b: Run): boolean => !a.bold === !b.bold && !a.italic === !b.italic && !a.strike === !b.strike && !a.code === !b.code && a.link === b.link;

/** The runs with neighbours of the same marks joined and empty ones left out. */
export function tidied(runs: readonly Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    if (run.text === "") continue;
    const last = out.at(-1);
    if (last && sameMarks(last, run)) out[out.length - 1] = { ...last, text: last.text + run.text };
    else out.push(run);
  }
  return out;
}

/** The runs of a line of Markdown. */
export const runsOf = (markdown: string): Run[] => tidied(read(markdown, {}));

export const sameRuns = (a: readonly Run[], b: readonly Run[]): boolean => a.length === b.length && a.every((run, i) => run.text === b[i]?.text && sameMarks(run, b[i] as Run));

/** Words as Markdown that says just these words: a sign that would be read as a mark is escaped. */
export function escaped(text: string): string {
  return text
    .split(new RegExp(`(${VERBATIM})`))
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/\\(?=[!-/:-@[-`{-~])|[*`[]|~~/g, (sign) => (sign === "~~" ? "\\~\\~" : `\\${sign}`)).replace(/(?<!\w)_|_(?!\w)/g, "\\_")))
    .join("");
}

function codeOf(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((bar) => bar.length));
  const bar = "`".repeat(longest + 1);
  const room = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${bar}${room}${text}${room}${bar}`;
}

/** The runs as Markdown. Spaces at the ends of marked words stand outside the marks, where Markdown wants them. */
export function markdownOf(runs: readonly Run[]): string {
  return tidied(runs)
    .map((run) => {
      const [, before = "", words = "", after = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text) ?? [];
      if (words === "") return run.text;
      let out = run.code ? codeOf(words) : escaped(words);
      if (run.strike) out = `~~${out}~~`;
      if (run.italic) out = `*${out}*`;
      if (run.bold) out = `**${out}**`;
      if (run.link !== undefined) out = `[${out}](${run.link})`;
      return `${before}${out}${after}`;
    })
    .join("");
}

export const textOf = (runs: readonly Run[]): string => runs.map((run) => run.text).join("");

/** The runs before and after the place `at` in their text. */
export function cutRuns(runs: readonly Run[], at: number): [Run[], Run[]] {
  const before: Run[] = [];
  const after: Run[] = [];
  let from = 0;
  for (const run of runs) {
    const here = Math.min(Math.max(at - from, 0), run.text.length);
    before.push({ ...run, text: run.text.slice(0, here) });
    after.push({ ...run, text: run.text.slice(here) });
    from += run.text.length;
  }
  return [tidied(before), tidied(after)];
}
