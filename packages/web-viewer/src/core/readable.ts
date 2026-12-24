// A line of Markdown as a reader sees it, by the desktop app's rules, for
// titles, list rows and task rows.

const numbered = (marker: string) => /^\d+[.)]$/.test(marker);

/** `line` without the marks of its block and of its text. */
export const readable = (line: string): string => inlineText(withoutBlockMarks(line));

function withoutBlockMarks(line: string): string {
  let t = line.trim();
  for (;;) {
    const before = t;
    while (t.startsWith(">")) t = t.slice(1).trimStart();
    if (t.startsWith("[!") && t.includes("]", 2)) t = t.slice(t.indexOf("]", 2) + 1).trimStart();
    t = t.replace(/^#{1,6} +/, "");
    const space = t.indexOf(" ");
    if (space > 0 && (/^[-*+]$/.test(t.slice(0, space)) || numbered(t.slice(0, space)))) t = t.slice(space + 1).trimStart();
    t = t.replace(/^\[[ xX]\] /, "").trimStart();
    if (t === before) return t;
  }
}

/** `line` with its pictures as their captions and without its footnote marks: a list row has no use for a file's name or size. */
export const captioned = (line: string): string => withoutPictures(line.includes("[^") ? line.replace(/\[\^[^\]\s]+\](?!:)/g, "") : line);

const withoutPictures = (line: string): string => (line.includes("![") ? line.replace(/!\[[^\]\n]*\]\([^\s()]*(?:\s+"([^"\n]*)")?\)/g, (_, caption?: string) => caption ?? "") : line);

const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** The text of a run of Markdown: links by their words, code and formulas by their source, tags and marks gone. */
export function inlineText(source: string): string {
  let out = "";
  let i = 0;
  const upTo = (what: string, from: number, most: number) => {
    const at = source.slice(from, from + most).indexOf(what);
    return at < 0 ? -1 : from + at;
  };
  while (i < source.length) {
    const c = source[i]!;
    const rest = (mark: string) => source.startsWith(mark, i);
    if (c === "`") {
      const ticks = /^`+/.exec(source.slice(i, i + 300))![0].length;
      const end = upTo("`".repeat(ticks), i + ticks, 300);
      if (end >= 0 && source[end + ticks] !== "`") {
        out += source.slice(i + ticks, end).trim();
        i = end;
      }
      i += ticks;
      continue;
    }
    if (c === "$") {
      const dollars = rest("$$") ? 2 : 1;
      const end = upTo("$".repeat(dollars), i + dollars, 300);
      const tex = end < 0 ? "" : source.slice(i + dollars, end);
      if (tex.trim() && (dollars === 2 || !(/^\s|\s$/.test(tex) || /^\d/.test(source[end + 1] ?? "")))) {
        out += tex.trim();
        i = end + dollars;
        continue;
      }
    }
    if (rest("[[") || rest("![[")) {
      const from = i + (c === "!" ? 3 : 2);
      const end = upTo("]]", from, 300);
      if (end >= 0) {
        const inner = source.slice(from, end);
        const bar = inner.indexOf("|");
        out += (bar < 0 ? inner.split("#")[0]! : inner.slice(bar + 1)).trim();
        i = end + 2;
        continue;
      }
    }
    if (c === "<") {
      const end = upTo(">", i, 300);
      if (end >= 0) {
        i = end + 1;
        continue;
      }
    }
    if (c === "[") {
      const close = upTo("](", i, 300);
      const end = close < 0 ? -1 : upTo(")", close, 500);
      if (end >= 0) {
        out += source.slice(i + 1, close);
        i = end + 1;
        continue;
      }
    }
    if (c === "\\" && /^[!-/:-@[-`{-~]$/.test(source[i + 1] ?? "")) {
      out += source[i + 1];
      i += 2;
      continue;
    }
    if (rest("**") || rest("__") || rest("~~")) {
      i += 2;
      continue;
    }
    if ((c === "*" || c === "_") && isWord(out[out.length - 1]) !== isWord(source[i + 1])) {
      i++;
      continue;
    }
    out += c;
    i++;
  }
  return out.split(/\s+/).filter(Boolean).join(" ");
}
