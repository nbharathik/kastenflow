// The line of a chat in which some words were said, for the list of chats.
// The app looks through the kept chats in the backend (store/search.rs); this
// is the same for the chats of the window.

/** How much of the text shows before and after the words found, in characters. */
const BEFORE = 40;
const AFTER = 80;

const onOneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** The texts of messages, in the window's shape or as a chat was kept: what was asked and answered, not the steps between. */
export function saidIn(messages: readonly unknown[]): string[] {
  return messages.flatMap((message) => {
    const { text, parts } = (message ?? {}) as { text?: unknown; parts?: unknown };
    const answered = Array.isArray(parts) ? (parts as { kind?: string; text?: string }[]).flatMap((p) => (p.kind === "text" && p.text ? [p.text] : [])) : [];
    return [...(typeof text === "string" ? [text] : []), ...answered];
  });
}

/** The line around the first place `query` stands in one of `texts`; null when it is nowhere. */
export function lineWith(texts: readonly string[], query: string): string | null {
  const wanted = onOneLine(query).toLowerCase();
  if (!wanted) return null;
  for (const text of texts) {
    // Most texts do not have the words: that is known before the text is laid on one line.
    if (!text.toLowerCase().includes(wanted.split(" ")[0]!)) continue;
    const line = onOneLine(text);
    const at = line.toLowerCase().indexOf(wanted);
    if (at < 0) continue;
    const from = Math.max(0, at - BEFORE);
    const to = Math.min(line.length, at + wanted.length + AFTER);
    return `${from > 0 ? "…" : ""}${line.slice(from, to)}${to < line.length ? "…" : ""}`;
  }
  return null;
}

/** A found line as it reads: without the marks an answer is written with, which the cut may have left halves of. */
export function plainLine(line: string): string {
  return line
    .replace(/^…\*+/, "…")
    .replace(/\*{2,3}|`+|\[\[|\]\]/g, "")
    .replace(/(^|\s)#{1,6}\s+/g, "$1");
}
