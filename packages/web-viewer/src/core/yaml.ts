// The YAML notes keep at their top and the vault keeps in its small files:
// maps, lists, quoted and plain texts, `[a, b]`, `{a: 1}` and block texts.
// It is not all of YAML. What it cannot read it says so by throwing, and the
// note is then listed by its file's name.

export type Yaml = string | null | Yaml[] | { [key: string]: Yaml };
export type YamlMap = { [key: string]: Yaml };

interface Line {
  indent: number;
  text: string;
  raw: string;
}

const DEEPEST = 20;

/** Reads a YAML text. Every scalar comes back as the text it is; an empty one as null. */
export function parseYaml(source: string): Yaml {
  const lines: Line[] = [];
  for (const raw of source.split(/\r\n?|\n/)) {
    const text = raw.trimStart();
    lines.push({ indent: raw.length - text.length, text: text.trimEnd(), raw });
  }
  let at = 0;
  skip();
  if (at >= lines.length) return null;
  const value = block(lines[at]!.indent, 0);
  skip();
  if (at < lines.length) throw new Error("not YAML");
  return value;

  function skip(): void {
    while (at < lines.length && (lines[at]!.text === "" || lines[at]!.text.startsWith("#"))) at++;
  }

  function block(indent: number, depth: number): Yaml {
    if (depth > DEEPEST) throw new Error("too deep");
    const line = lines[at]!;
    if (/^-(?:\s|$)/.test(line.text)) return list(indent, depth);
    if (keyOf(line.text)) return map(indent, depth);
    at++;
    let text = line.text;
    // A quoted or plain text may run on over the next lines.
    while (at < lines.length && lines[at]!.text !== "" && lines[at]!.indent >= indent) text += ` ${lines[at++]!.text}`;
    return inlineValue(text);
  }

  function list(indent: number, depth: number): Yaml[] {
    const out: Yaml[] = [];
    for (skip(); at < lines.length && lines[at]!.indent === indent && /^-(?:\s|$)/.test(lines[at]!.text); skip()) {
      const line = lines[at]!;
      const rest = line.text.slice(1).trimStart();
      if (rest === "" || rest.startsWith("#")) {
        at++;
        out.push(below(indent + 1, depth));
      } else if (/^-\s/.test(rest) || keyOf(rest)) {
        // The item is a map or a list that starts on this very line.
        const inner = indent + (line.text.length - rest.length);
        lines[at] = { indent: inner, text: rest, raw: " ".repeat(inner) + rest };
        out.push(block(inner, depth + 1));
      } else {
        at++;
        out.push(valueOf(rest, indent, depth));
      }
    }
    return out;
  }

  function map(indent: number, depth: number): YamlMap {
    const out: YamlMap = Object.create(null) as YamlMap;
    for (skip(); at < lines.length && lines[at]!.indent === indent; skip()) {
      const found = keyOf(lines[at]!.text);
      if (!found) throw new Error("not a map");
      at++;
      const { key, rest } = found;
      if (rest === "" || rest.startsWith("#")) {
        skip();
        const next = lines[at];
        // A list may stand at the same margin as its key.
        out[key] = next && next.indent === indent && /^-(?:\s|$)/.test(next.text) ? list(indent, depth + 1) : below(indent + 1, depth);
      } else out[key] = valueOf(rest, indent, depth);
    }
    if (at < lines.length && lines[at]!.indent > indent) throw new Error("odd margin");
    return out;
  }

  /** The block on the lines below, when they stand at `least` or further in. */
  function below(least: number, depth: number): Yaml {
    skip();
    return at < lines.length && lines[at]!.indent >= least ? block(lines[at]!.indent, depth + 1) : null;
  }

  function valueOf(text: string, indent: number, depth: number): Yaml {
    const style = /^([|>])([+-]?)\d?([+-]?)(?:\s+#.*)?$/.exec(text);
    if (style) return blockText(style[1] === ">", (style[2] || style[3]) === "-", indent);
    if (depth > DEEPEST) return inlineValue(text);
    // A flow value or a quoted text may close on a later line; a plain text may run on.
    if (/^["'[{]/.test(text)) return overLines(text);
    let whole = text;
    while (at < lines.length && lines[at]!.indent > indent && lines[at]!.text !== "") whole += ` ${lines[at++]!.text}`;
    return inlineValue(whole);
  }

  /** A value that starts with `text` and closes there or on a later line. Each line is read once, however many it takes. */
  function overLines(text: string): Yaml {
    let taken = 1;
    /** Where each line taken in ends in the whole text. */
    const ends = [text.length];
    const { value, end } = flowValue(text, () => {
      // Twice as many each time: adding them one by one would copy the whole text for each.
      const more = lines.slice(at + ends.length - 1, at + ends.length - 1 + taken);
      if (more.length === 0) return null;
      taken *= 2;
      for (const line of more) ends.push(ends.at(-1)! + 1 + line.text.length);
      return more.map((line) => ` ${line.text}`).join("");
    });
    const last = ends.findIndex((one) => one >= end.at);
    if (!nothingAfter(end.text.slice(end.at, ends[last]))) throw new Error("text after a value");
    at += last;
    return value;
  }

  function blockText(folded: boolean, strip: boolean, indent: number): string {
    const rows: string[] = [];
    let margin = -1;
    while (at < lines.length) {
      const line = lines[at]!;
      if (line.text !== "" && line.indent <= indent) break;
      if (margin < 0 && line.text !== "") margin = line.indent;
      rows.push(line.text === "" ? "" : line.raw.slice(margin));
      at++;
    }
    while (rows.length > 0 && rows[rows.length - 1] === "") rows.pop();
    const text = folded ? rows.join("\n").replace(/([^\n])\n(?=[^\n\s])/g, "$1 ") : rows.join("\n");
    return strip || text === "" ? text : `${text}\n`;
  }
}

/** `key: rest`, or null when the line is no entry of a map. */
function keyOf(text: string): { key: string; rest: string } | null {
  const quoted = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')\s*:(?:\s+(.*))?$/.exec(text);
  if (quoted) return { key: String(inlineValue(quoted[1]!)), rest: quoted[2] ?? "" };
  if (/^["'[{&*!|>%@`#,]/.test(text)) return null;
  const colon = /:(?=\s|$)/.exec(text);
  return colon && colon.index > 0 ? { key: text.slice(0, colon.index).trimEnd(), rest: text.slice(colon.index + 1).trim() } : null;
}

/** One value written on a line: quoted, `[…]`, `{…}` or plain. */
function inlineValue(text: string): Yaml {
  const { value, end } = flowValue(text);
  if (!nothingAfter(text.slice(end.at))) throw new Error("text after a value");
  return value;
}

/** Whether only spaces or a remark follow a value on its line. */
const nothingAfter = (rest: string): boolean => /^\s*(?:#|$)/.test(rest);

/** The value `text` starts with, and where in the text it ends. `more` gives further text while the value is still open, null when there is none. */
function flowValue(text: string, more: () => string | null = () => null): { value: Yaml; end: { text: string; at: number } } {
  let at = 0;
  const value = read("", 0);
  return { value, end: { text, at } };

  /** Whether there is a sign at `where`, taking in more text if need be. */
  function has(where: number): boolean {
    while (where >= text.length) {
      const next = more();
      if (next === null) return false;
      text += next;
    }
    return true;
  }

  function space(): void {
    while (has(at) && /\s/.test(text[at]!)) at++;
  }

  function read(until: string, depth: number): Yaml {
    if (depth > DEEPEST) throw new Error("too deep");
    space();
    const c = text[at];
    if (c === "[") {
      at++;
      const out: Yaml[] = [];
      for (;;) {
        space();
        if (!has(at)) throw new Error("list not closed");
        if (text[at] === "]") return at++, out;
        out.push(read(",]", depth + 1));
        space();
        if (text[at] === ",") at++;
        else if (text[at] !== "]") throw new Error("list not closed");
      }
    }
    if (c === "{") {
      at++;
      const out: YamlMap = Object.create(null) as YamlMap;
      for (;;) {
        space();
        if (!has(at)) throw new Error("map not closed");
        if (text[at] === "}") return at++, out;
        const key = String(read(":,}", depth + 1) ?? "");
        space();
        if (text[at] === ":") {
          at++;
          out[key] = read(",}", depth + 1);
        } else out[key] = null;
        space();
        if (text[at] === ",") at++;
        else if (text[at] !== "}") throw new Error("map not closed");
      }
    }
    if (c === '"') return doubleQuoted();
    if (c === "'") return singleQuoted();
    return plain(until);
  }

  function doubleQuoted(): string {
    let out = "";
    for (at++; has(at); at++) {
      const c = text[at]!;
      if (c === '"') return at++, out;
      if (c !== "\\") {
        out += c;
        continue;
      }
      const next = has(++at) ? text[at]! : "";
      const wide = { x: 2, u: 4, U: 8 }[next];
      if (wide) {
        has(at + wide);
        const code = parseInt(text.slice(at + 1, at + 1 + wide), 16);
        if (Number.isNaN(code) || code > 0x10ffff) throw new Error("bad escape");
        out += String.fromCodePoint(code);
        at += wide;
      } else out += { n: "\n", t: "\t", r: "\r", "0": "\0", a: "\x07", b: "\b", e: "\x1b", f: "\f", v: "\v", _: "\u00a0" }[next] ?? next;
    }
    throw new Error("quote not closed");
  }

  function singleQuoted(): string {
    let out = "";
    for (at++; has(at); at++) {
      if (text[at] !== "'") out += text[at];
      else if (has(at + 1) && text[at + 1] === "'") out += text[at++];
      else return at++, out;
    }
    throw new Error("quote not closed");
  }

  function plain(until: string): string | null {
    const from = at;
    for (; has(at); at++) {
      const c = text[at]!;
      if (c === "#" && at > 0 && /\s/.test(text[at - 1]!)) break;
      if (until.includes(c) && (c !== ":" || /[\s,}]/.test(text[at + 1] ?? " "))) break;
      // In plain text a colon and a space begin a map, which cannot stand here.
      if (!until && c === ":" && /^\s?$/.test(text[at + 1] ?? "")) throw new Error("a map inside a text");
    }
    const value = text.slice(from, at).trim();
    if (/^[&*!%@`]/.test(value)) throw new Error("a mark this reader does not know");
    return value === "" || value === "~" || value === "null" ? null : value;
  }
}

export const isMap = (value: Yaml | undefined): value is YamlMap => typeof value === "object" && value !== null && !Array.isArray(value);

/** A scalar's text; "" for anything else. */
export const textOf = (value: Yaml | undefined): string => (typeof value === "string" ? value.trim() : "");

/** A list, or one value standing for a list of one, as texts. */
export const textsOf = (value: Yaml | undefined): string[] => (Array.isArray(value) ? value : [value]).map(textOf).filter((text) => text !== "");
