// Cell values as the table shows and sends them. The core checks every
// value against the tag's schema; these only shape what is typed and read.

export { readableDate } from "../../../../lib/dates";

/** A link as its host and path: "github.com/me/repo". */
export function urlLabel(url: string): string {
  const trimmed = url.trim();
  if (/^mailto:/i.test(trimmed)) return trimmed.slice(7);
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:www\.)?(.+?)\/?$/i.exec(trimmed);
  return match ? match[1]! : trimmed;
}

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
const THOUSANDS = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;

/** A number as people write one: "1,250.75" too. */
export function numberOf(text: string): number | null {
  const t = text.replace(/\s/g, "");
  const plain = THOUSANDS.test(t) ? t.replaceAll(",", "") : t;
  if (!NUMBER.test(plain)) return null;
  const n = Number(plain);
  return Number.isFinite(n) ? n : null;
}

/** Typed text as a number, null when empty, else as typed. */
export function numberFrom(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return numberOf(trimmed) ?? trimmed;
}

/** `record[key]` when the record itself has it: never an object's own
 * methods, whatever a schema names its property or type. */
export const own = <T>(record: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined);

/** Options and values match without regard to case, as the core's checks do. */
export const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** An empty list is stored as no value. */
export const listOrNull = (items: string[]) => (items.length > 0 ? items : null);

const empty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** Whether two values are the same; every empty value counts as one. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (empty(a) || empty(b)) return empty(a) && empty(b);
  return JSON.stringify(a) === JSON.stringify(b);
}
