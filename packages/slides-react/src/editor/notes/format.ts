// Styles in speaker notes are Markdown: a style wraps the words picked in its marks (or takes them off again), and a list or a heading
// starts each line picked. The presenter's view and the exports draw them.

export interface Edit {
  text: string;
  start: number;
  end: number;
}

export type Style = "bold" | "italic" | "strike" | "highlight" | "bullets" | "numbers" | "heading";

const MARKS: Partial<Record<Style, string>> = { bold: "**", italic: "*", strike: "~~", highlight: "==" };
const STARTS: Partial<Record<Style, string>> = { bullets: "- ", numbers: "1. ", heading: "## " };

/** The notes after a style is put on the words from `start` to `end` (or taken off, when they already have it). */
export function applyStyle(text: string, start: number, end: number, style: Style): Edit {
  const mark = MARKS[style];
  if (mark) return wrap(text, start, end, mark);
  return startLines(text, start, end, STARTS[style] ?? "");
}

function wrap(text: string, start: number, end: number, mark: string): Edit {
  const before = text.slice(0, start);
  const words = text.slice(start, end);
  const after = text.slice(end);
  // Marks just outside the words picked: take them off.
  if (before.endsWith(mark) && after.startsWith(mark) && !(mark === "*" && before.endsWith("**") && after.startsWith("**"))) {
    return { text: before.slice(0, -mark.length) + words + after.slice(mark.length), start: start - mark.length, end: end - mark.length };
  }
  // Marks inside the words picked: take them off.
  if (words.length >= mark.length * 2 && words.startsWith(mark) && words.endsWith(mark)) {
    const bare = words.slice(mark.length, -mark.length);
    return { text: before + bare + after, start, end: start + bare.length };
  }
  return { text: before + mark + words + mark + after, start: start + mark.length, end: end + mark.length };
}

function startLines(text: string, start: number, end: number, prefix: string): Edit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const to = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const lineEnd = text.indexOf("\n", to);
  const until = lineEnd === -1 ? text.length : lineEnd;
  const rows = text.slice(from, until).split("\n");
  // Every line already starts so: take the start off.
  const all = rows.every((row) => row.startsWith(prefix));
  const changed = rows.map((row) => (all ? row.slice(prefix.length) : row.startsWith(prefix) ? row : prefix + row)).join("\n");
  const next = text.slice(0, from) + changed + text.slice(until);
  return { text: next, start: from, end: from + changed.length };
}

/** The style a key gives (Ctrl or Cmd with B, I or Shift+X), if any. */
export function styleOfKey(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): Style | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (!event.shiftKey && key === "b") return "bold";
  if (!event.shiftKey && key === "i") return "italic";
  if (event.shiftKey && key === "x") return "strike";
  if (event.shiftKey && key === "h") return "highlight";
  return null;
}
