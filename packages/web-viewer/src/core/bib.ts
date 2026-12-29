// Who wrote a cited work, and when, out of the vault's `.bib` files: enough
// for "(Vaswani et al., 2017)". It takes what it can and never throws.

export interface Work {
  who: string;
  year: string;
  title: string;
}

const LONGEST = 4_000_000;
const ENTRY = 64_000;
const ACCENTS: Record<string, string> = { "'": "\u0301", "`": "\u0300", "^": "\u0302", '"': "\u0308", "~": "\u0303", "=": "\u0304", ".": "\u0307", c: "\u0327", v: "\u030c", u: "\u0306", H: "\u030b", k: "\u0328", r: "\u030a" };
const LETTERS: Record<string, string> = { L: "Ł", l: "ł", O: "Ø", o: "ø", ss: "ß", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", i: "i", j: "j" };

/** The works in a BibTeX text, by key. Of two entries with one key the first counts. */
export function readBib(source: string): Map<string, Work> {
  const text = source.slice(0, LONGEST);
  const works = new Map<string, Work>();
  const head = /@\s*([A-Za-z]+)\s*[{(]\s*([^\s,{}()"']+)\s*,/g;
  for (let match = head.exec(text); match; match = head.exec(text)) {
    if (/^(?:comment|string|preamble)$/i.test(match[1]!)) continue;
    const from = match.index + match[0].length;
    const { fields, end } = fieldsAt(text, from, Math.min(text.length, from + ENTRY));
    head.lastIndex = end;
    if (works.has(match[2]!)) continue;
    const names = (fields.get("author") ?? fields.get("editor") ?? "").split(/\s+and\s+/i).map(lastName).filter(Boolean);
    const title = plain(fields.get("title") ?? "");
    const short = title.length > 40 ? `${title.slice(0, 39).trimEnd()}…` : title;
    works.set(match[2]!, { who: whoOf(names) || short || match[2]!, year: /\d{4}/.exec(fields.get("year") ?? fields.get("date") ?? "")?.[0] ?? "", title });
  }
  return works;
}

function whoOf(names: string[]): string {
  const more = names[names.length - 1]?.toLowerCase() === "others";
  const people = more ? names.slice(0, -1) : names;
  if (people.length === 1 && !more) return people[0]!;
  if (people.length === 2 && !more) return `${people[0]} and ${people[1]}`;
  return people[0] ? `${people[0]} et al.` : "";
}

/** "Vaswani, Ashish" and "Ashish Vaswani" are Vaswani; a name in braces is whole. */
function lastName(name: string): string {
  const text = name.trim();
  if (/^\{[^{}]*\}$/.test(text)) return plain(text);
  const clean = plain(text);
  if (clean.includes(",")) return clean.split(",")[0]!.trim();
  const words = clean.split(" ");
  const small = words.findIndex((word, i) => i > 0 && i < words.length - 1 && /^\p{Ll}/u.test(word));
  return small > 0 ? words.slice(small).join(" ") : (words[words.length - 1] ?? "");
}

function fieldsAt(text: string, from: number, limit: number): { fields: Map<string, string>; end: number } {
  const fields = new Map<string, string>();
  const name = /[\s,]*([A-Za-z][\w-]*)\s*=\s*/y;
  let at = from;
  for (;;) {
    name.lastIndex = at;
    const match = name.exec(text);
    if (!match || match.index + match[0].length >= limit) return { fields, end: at };
    at = match.index + match[0].length;
    const start = at;
    let depth = 0;
    let quoted = false;
    for (; at < limit; at++) {
      const c = text[at]!;
      if (c === "\\") at++;
      else if (c === "{") depth++;
      else if (c === "}" && depth > 0) depth--;
      else if (c === '"' && depth === 0) quoted = !quoted;
      else if (!quoted && depth === 0 && (c === "," || c === "}" || c === ")")) break;
    }
    const key = match[1]!.toLowerCase();
    if (!fields.has(key)) fields.set(key, text.slice(start, at).trim().replace(/^(?:\{([\s\S]*)\}|"([\s\S]*)")$/, "$1$2"));
    if (text[at] !== ",") return { fields, end: at };
  }
}

function plain(raw: string): string {
  return raw
    .replace(/\\([`'^"~=.])\s*\{?\\?([A-Za-z])\}?/g, (_, mark: string, letter: string) => letter + ACCENTS[mark])
    .replace(/\\([cvuHkr])(?:\s*\{\\?([A-Za-z])\}|\s+([A-Za-z]))/g, (_, mark: string, braced?: string, spaced?: string) => (braced ?? spaced ?? "") + ACCENTS[mark])
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|L|l|O|o|i|j)(?![A-Za-z])\s*/g, (_, name: string) => LETTERS[name] ?? "")
    .replace(/\\[A-Za-z]+\s*|[{}]/g, "")
    .replace(/\\(.)/g, "$1")
    .replace(/[~\s]+/g, " ")
    .trim()
    .normalize("NFC");
}
