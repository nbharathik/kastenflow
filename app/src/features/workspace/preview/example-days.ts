// The example vault is written around one fixed day. When it is opened, every
// day in it moves by the same number of days, so that its journal, to-dos and
// dates lie around today. Only the example's own files go through here.

import { addDays } from "../../../lib/dates";
import { isRealDay } from "../../../lib/due";

/** The day the files in fixtures/preview-vault take to be today. */
export const EXAMPLE_DAY = "2026-10-07";

const DAY = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g;
const JOURNAL = /^journal\/\d{4}\/(\d{4})-/;

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** `files` with every day in their names and texts moved, so that what was on `base` is on `today`. */
export function moveDays(files: Readonly<Record<string, string>>, today: string, base = EXAMPLE_DAY): Record<string, string> {
  const by = daysBetween(base, today);
  const moved = (text: string) => (by === 0 ? text : text.replace(DAY, (day) => (isRealDay(day) ? addDays(day, by) : day)));
  // A journal day lies in the folder of its year.
  return Object.fromEntries(Object.entries(files).map(([path, text]) => [moved(path).replace(JOURNAL, "journal/$1/$1-"), moved(text)]));
}
