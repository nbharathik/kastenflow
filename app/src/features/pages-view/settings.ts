// The settings a view in a page keeps in its opening comment: one JSON object.
// It is changed as text, one key at a time, so that keys this app does not know,
// their order and the way they were written all stay.

export type Settings = Record<string, unknown>;

/** One key of the object: what it is called, and where it, its value and the comma before it stand in the text. */
interface Member {
  key: string;
  from: number;
  valueFrom: number;
  to: number;
}

/** The settings `text` holds; null when it is not one JSON object. */
export function readSettings(text: string): Settings | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Settings) : null;
  } catch {
    return null;
  }
}

const STRING = /"(?:[^"\\]|\\.)*"/g;
const hex = (char: string) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;

/** A value as JSON that is safe inside a comment: nothing in it ends the comment (`-->`), and nothing reads as a link (`[[`). */
export function commentJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(STRING, (text) => text.replace(/-(?=-)|(?<=-)-|>/g, hex).replace(/\[\[/g, (pair) => `${hex(pair)}[`))
    .replace(/\[(?=\[)/g, (bracket, at: number, all: string) => (insideString(all, at) ? bracket : "[ "));
}

function insideString(text: string, at: number): boolean {
  for (const match of text.matchAll(STRING)) if (match.index < at && at < match.index + match[0].length) return true;
  return false;
}

/** The members of the valid JSON object `text`, in the order written. */
function membersOf(text: string): Member[] {
  const out: Member[] = [];
  let depth = 0;
  let start = -1;
  let key: string | null = null;
  let valueFrom = -1;
  const end = (at: number) => {
    if (key !== null) out.push({ key, from: start, valueFrom, to: text.slice(0, at).trimEnd().length });
    key = null;
    start = -1;
    valueFrom = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '"') {
      STRING.lastIndex = i;
      const all = STRING.exec(text)![0];
      STRING.lastIndex = 0;
      if (depth === 1 && key === null) {
        key = JSON.parse(all) as string;
        start = i;
      } else if (valueFrom < 0) valueFrom = i;
      i += all.length - 1;
    } else if (depth === 1 && char === ",") end(i);
    else if (char === "}" || char === "]") {
      if (depth === 1) end(i);
      depth--;
    } else {
      if (depth === 1 && key !== null && valueFrom < 0 && char !== ":" && !/\s/.test(char)) valueFrom = i;
      if (char === "{" || char === "[") depth++;
    }
  }
  return out;
}

export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** `text` with these keys set (undefined takes a key out); "" when nothing is left. A key whose value is the same keeps its text. */
export function changeSettings(text: string, change: Settings): string {
  let out = text.trim() === "" ? "{}" : text;
  for (const [key, value] of Object.entries(change)) {
    const members = membersOf(out);
    // A key written twice counts as its last one does, as JSON reads it.
    const at = members.findLastIndex((m) => m.key === key);
    const member = members[at];
    if (!member) {
      if (value === undefined) continue;
      const last = members.at(-1);
      const place = last ? last.to : out.indexOf("{") + 1;
      out = `${out.slice(0, place)}${last ? "," : ""}${commentJson(key)}:${commentJson(value)}${out.slice(place)}`;
    } else if (value === undefined) {
      const kept = members.filter((m) => m.key !== key);
      if (kept.length === 0) return "";
      // From the last to the first, so that the places of those before still hold.
      for (let i = members.length - 1; i >= 0; i--) {
        if (members[i]!.key !== key) continue;
        const from = i > 0 ? members[i - 1]!.to : members[i]!.from;
        const to = i > 0 ? members[i]!.to : (members[i + 1]?.from ?? members[i]!.to);
        out = out.slice(0, from) + out.slice(to);
      }
    } else if (!sameJson(JSON.parse(out.slice(member.valueFrom, member.to)), value)) {
      out = out.slice(0, member.valueFrom) + commentJson(value) + out.slice(member.to);
    }
  }
  return membersOf(out).length === 0 ? "" : out;
}
