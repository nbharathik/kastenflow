// Citations as Pandoc writes them: `[@key]`, `[see @a, p. 4; @b]`, `[-@key]`.
// An `@` begins a key only after the bracket, a space, a `;` or a `-`, so a
// mail address is none.

export interface CiteItem {
  key: string;
  /** Where it starts (at the `-` of a suppressed author) and just past its key, counting from the group's `[`. */
  from: number;
  to: number;
  /** `-@key`: only the year is shown. */
  yearOnly: boolean;
}

export interface CiteGroup {
  from: number;
  to: number;
  items: CiteItem[];
}

const LONGEST = 2000;
const KEY = /[\p{L}\p{N}_](?:[\p{L}\p{N}_]|[:.#$%&\-+?<>~/](?=[\p{L}\p{N}_]))*/uy;

function itemsIn(group: string): CiteItem[] {
  const items: CiteItem[] = [];
  let from = 1;
  for (let at = group.indexOf("@", from); at >= 0; at = group.indexOf("@", from)) {
    from = at + 1;
    const before = group[at - 1]!;
    const dashed = before === "-" && " ;[".includes(group[at - 2] ?? "");
    if (!(at === 1 || before === " " || before === ";" || dashed)) continue;
    KEY.lastIndex = at + 1;
    const key = KEY.exec(group)?.[0];
    if (!key) continue;
    from = at + 1 + key.length;
    items.push({ key, from: at - (dashed ? 1 : 0), to: from, yearOnly: dashed });
  }
  return items;
}

/** The citations in `text`, in order. */
export function citationsIn(text: string): CiteGroup[] {
  const out: CiteGroup[] = [];
  if (!text.includes("@") || !text.includes("[")) return out;
  for (let i = text.indexOf("["); i >= 0; i = text.indexOf("[", i + 1)) {
    const close = text.slice(i, i + LONGEST).indexOf("]");
    if (close < 0) break;
    // Of nested brackets only the innermost can hold a citation.
    const inner = text.lastIndexOf("[", i + close);
    const end = i + close + 1;
    const items = "([:".includes(text[end] || " ") ? [] : itemsIn(text.slice(inner, end));
    if (items.length > 0) out.push({ from: inner, to: end, items });
    i = end - 1;
  }
  return out;
}

/** What a group reads: "(see Vaswani et al., 2017, p. 4; Devlin and Chang, 2019)". A key nobody knows is shown as the key. */
export function citeLabel(group: string, items: readonly CiteItem[], name: (key: string) => { who: string; year: string } | null): string {
  let out = "";
  let from = 1;
  for (const item of items) {
    const work = name(item.key);
    out += group.slice(from, item.from);
    out += work ? (item.yearOnly ? work.year || work.who : [work.who, work.year].filter(Boolean).join(", ")) : item.key;
    from = item.to;
  }
  return `(${(out + group.slice(from, -1)).trim()})`;
}
