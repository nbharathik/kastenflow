// The fields of an AI action: words of it that change each time, written
// `{{name}}` in its text and named in its file. Here they are marked, named,
// taken back and filled in.

/** The longest name of a field, and the most of them (as the core has it). */
export const FIELD_NAME = 60;
export const MOST_FIELDS = 12;

const mark = (name: string): string => `{{${name}}}`;

/** A name for a field, without what the file cannot hold. */
export const fieldName = (typed: string): string => typed.replace(/[{}\s]+/g, " ").slice(0, FIELD_NAME);

/** Makes the words from `from` to `to` a field called after them; null when there are none, or they are part of one. */
export function markField(text: string, from: number, to: number, fields: readonly string[]): { text: string; name: string } | null {
  const picked = text.slice(from, to);
  const words = picked.trim();
  if (!words || /[{}]/.test(words) || fields.length >= MOST_FIELDS) return null;
  const start = from + picked.indexOf(words);
  // Inside the braces of one that is there already.
  if (fields.some((name) => [...text.matchAll(/\{\{[^{}]*\}\}/g)].some((m) => m[0] === mark(name) && start < m.index + m[0].length && start + words.length > m.index))) return null;
  const name = fieldName(words).trim();
  return { text: text.slice(0, start) + mark(name) + text.slice(start + words.length), name };
}

/** Gives a field another name, wherever it stands. */
export const renameField = (text: string, name: string, next: string): string => text.replaceAll(mark(name), () => mark(next));

/** Makes a field plain words again. */
export const dropField = (text: string, name: string): string => text.replaceAll(mark(name), () => name);

/** The words with what was typed in each field. In one go, so that braces somebody typed are left as they are. */
export const fillFields = (text: string, values: Readonly<Record<string, string>>): string =>
  text.replace(/\{\{([^{}]*)\}\}/g, (all, name: string) => (Object.hasOwn(values, name) ? values[name]!.trim() : all));

/** A short name for an action, from the question it was. */
export function nameFrom(question: string): string {
  const [first = ""] = question.trim().split(/(?<=[.?!])\s|\n/);
  const words = first.replace(/[.?!:,;]+$/, "").split(/\s+/).slice(0, 6).join(" ");
  return words.slice(0, FIELD_NAME);
}
