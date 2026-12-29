// The person's own maths commands, read from a file of `\newcommand` lines as LaTeX has them. LaTeX takes the file as it is; formulas
// drawn here take what this makes of it. A line that cannot be used is named with what is wrong, and every other line still works.

/** A command formulas can use. */
export interface MathCommand {
  /** With its backslash. */
  name: string;
  /** How many arguments it takes, up to nine. */
  args: number;
  body: string;
  line: number;
}

/** A line that is not used, and why. */
export interface MathMistake {
  line: number;
  message: string;
}

export interface MathCommands {
  commands: MathCommand[];
  mistakes: MathMistake[];
}

/** Lines LaTeX needs and formulas do not: left to LaTeX without a word. */
const FOR_LATEX = new Set(["usepackage", "RequirePackage", "ProvidesPackage", "ProvidesFile", "NeedsTeXFormat", "makeatletter", "makeatother", "ensuremath", "relax", "endinput"]);
const NEW = new Set(["newcommand", "providecommand", "renewcommand", "DeclareRobustCommand"]);
const DEF = new Set(["def", "gdef", "edef", "xdef"]);

class Reader {
  at = 0;

  constructor(readonly text: string) {}

  /** The line the reader is on, from 1. */
  get line(): number {
    let line = 1;
    for (let i = this.text.indexOf("\n"); i >= 0 && i < this.at; i = this.text.indexOf("\n", i + 1)) line++;
    return line;
  }

  get next(): string {
    return this.text[this.at] ?? "";
  }

  blank(): void {
    while (/\s/.test(this.next)) this.at++;
  }

  eat(char: string): boolean {
    this.blank();
    if (this.next !== char) return false;
    this.at++;
    return true;
  }

  /** A command's name without its backslash: letters, or one sign. */
  name(): string | null {
    if (this.next !== "\\") return null;
    const found = /^\\([A-Za-z@]+|[^\sA-Za-z])/.exec(this.text.slice(this.at, this.at + 80));
    if (!found) return null;
    this.at += found[0].length;
    return found[1]!;
  }

  /** What stands between `open` and its `close`, or null when there is none or it never ends. */
  group(open = "{", close = "}"): string | null {
    this.blank();
    if (this.next !== open) return null;
    let depth = 0;
    for (let i = this.at; i < this.text.length; i++) {
      const char = this.text[i];
      if (char === "\\") i++;
      else if (char === open || char === "{") depth++;
      else if (char === close || char === "}") {
        depth--;
        if (depth > 0) continue;
        const inside = this.text.slice(this.at + 1, i);
        this.at = i + 1;
        return inside;
      }
    }
    return null;
  }

  /** On to the next line. */
  skipLine(): void {
    const end = this.text.indexOf("\n", this.at);
    this.at = end < 0 ? this.text.length : end + 1;
  }
}

/** The text without its comments; every line stays where it is. */
const bare = (text: string): string => text.replace(/\r\n?/g, "\n").replace(/\\[\s\S]|%[^\n]*/g, (found) => (found[0] === "%" ? "" : found));

/** The largest `#n` a body asks for. */
const asked = (body: string): number => Math.max(0, ...[...body.matchAll(/#([1-9])/g)].map((m) => Number(m[1])));

/** One command from where the reader stands (just after `\newcommand`, `\def`, …), or what is wrong with it. */
function define(from: Reader, kind: string): Omit<MathCommand, "line"> | string {
  from.eat("*");
  from.blank();
  let name: string | null;
  if (!DEF.has(kind) && from.next === "{") {
    const inside = (from.group() ?? "").trim();
    const reader = new Reader(inside);
    name = reader.name();
    if (name === null || reader.at !== inside.length) return `“${inside}” is not a name for a command: a backslash, then letters only`;
  } else name = from.name();
  if (name === null) return `\\${kind} needs the command's name next, as in \\${kind}{\\name}{…}`;
  const named = `\\${name}`;
  if (kind === "DeclareMathOperator") {
    const words = from.group();
    return words === null ? `${named} has no text in braces after it` : { name: named, args: 0, body: `\\operatorname{${words}}` };
  }
  let args = 0;
  if (DEF.has(kind)) {
    from.blank();
    for (; from.next === "#"; args++) from.at += 2;
    from.blank();
    if (from.next !== "{") return `${named} is written in a way only LaTeX reads: use \\newcommand{${named}}[1]{…}`;
  } else {
    const count = from.group("[", "]");
    if (count !== null) {
      args = Number(count.trim());
      if (!Number.isInteger(args) || args < 0 || args > 9) return `${named} says [${count}]: the number of arguments is 0 to 9`;
    }
    if (from.group("[", "]") !== null) {
      from.group();
      return `${named} has an optional argument, which only LaTeX documents can use`;
    }
  }
  const body = from.group();
  if (body === null) return `${named} has no text in braces, or a brace that is never closed`;
  if (asked(body) > args) return `${named} uses #${asked(body)} but takes ${args === 1 ? "1 argument" : `${args} arguments`}`;
  return { name: named, args, body };
}

/** The commands in `text`, and the lines that are not used. */
export function readMathCommands(text: string): MathCommands {
  const from = new Reader(bare(text));
  const commands: MathCommand[] = [];
  const mistakes: MathMistake[] = [];
  const lines = new Map<string, number>();
  for (;;) {
    from.blank();
    if (!from.next) break;
    const line = from.line;
    const start = from.at;
    const kind = from.name();
    if (kind !== null && FOR_LATEX.has(kind)) {
      from.group("[", "]");
      from.group();
      continue;
    }
    if (kind === null || !(NEW.has(kind) || DEF.has(kind) || kind === "DeclareMathOperator")) {
      mistakes.push({ line, message: kind === null ? "This line does not start with \\newcommand" : `\\${kind} is not used here: write \\newcommand{\\name}{…}` });
      from.skipLine();
      continue;
    }
    const star = from.next === "*";
    const made = define(from, kind);
    if (typeof made === "string") {
      mistakes.push({ line, message: made });
      // Whatever went wrong, the next line starts afresh.
      from.at = Math.max(start, Math.min(from.at, from.text.length));
      from.skipLine();
      continue;
    }
    if (star && kind === "DeclareMathOperator") made.body = made.body.replace("\\operatorname", "\\operatorname*");
    const before = lines.get(made.name);
    if (before !== undefined && kind === "providecommand") continue;
    if (before !== undefined && NEW.has(kind) && kind !== "renewcommand") {
      mistakes.push({ line, message: `${made.name} is already on line ${before}: use \\renewcommand to change it` });
      continue;
    }
    lines.set(made.name, line);
    const at = commands.findIndex((command) => command.name === made.name);
    if (at >= 0) commands.splice(at, 1);
    commands.push({ ...made, line });
  }
  return { commands, mistakes };
}

/** The commands as KaTeX takes them. */
export function katexMacros(commands: readonly MathCommand[]): Record<string, string> {
  const macros: Record<string, string> = {};
  for (const { name, args, body } of commands) {
    let text = body;
    // KaTeX counts the arguments by looking for #1, #2, … in the text, so one the text leaves out is given to it and dropped.
    for (let n = 1; n <= args; n++) if (!body.includes(`#${n}`)) text = `\\@firstoftwo{${text}}{#${n}}`;
    macros[name] = text;
  }
  return macros;
}
