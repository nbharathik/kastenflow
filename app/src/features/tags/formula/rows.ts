// Calculated cells in a tag's rows: which properties are formulas, and the
// rows with the core's values laid over their properties. Pure, unit tested.

import type { FormulaFill, NoteMeta, PropDef, TagSchema } from "../../../lib/vault/types";

export const isFormula = (def: PropDef | null | undefined): boolean => def?.type === "formula";

/** The tag's formula properties. */
export const formulaDefs = (schema: TagSchema | null): PropDef[] => (schema?.properties ?? []).filter(isFormula);

/** Per note path and formula key, why a cell has no value. */
export type CellProblems = Record<string, Record<string, string>>;

export const NO_PROBLEMS: CellProblems = {};

const NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });

/** A calculated value as the views say it: numbers grouped, empty as nothing. */
export function formulaText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") return Number.isFinite(value) ? NUMBER.format(value) : "";
  if (Array.isArray(value)) return value.map(formulaText).filter(Boolean).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

type Cells = Record<string, unknown>;

/** Two answers for one note say the same: one level of lists aside, values are plain. */
function sameCells(a: Cells, b: Cells): boolean {
  const keys = Object.keys(a);
  const same = (x: unknown, y: unknown) => Object.is(x, y) || (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => Object.is(v, y[i])));
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
}

/** The row last made of each note, to be used again while its cells say the same: a row that is the same object is not drawn again. */
const made = new WeakMap<NoteMeta, { cells: Cells; row: NoteMeta }>();

/** The rows with each formula's value set in their properties (a row the core
 * did not answer for keeps what it has, so its cells stay empty). The notes
 * passed in are not changed; a row without a value to set is the same object,
 * and so is one whose note and values are those of the time before. */
export function withFormulas(notes: readonly NoteMeta[], fill: FormulaFill | null): NoteMeta[] {
  if (!fill) return [...notes];
  return notes.map((note) => {
    const cells = fill.values[note.path];
    if (!cells) return note;
    const known = made.get(note);
    if (known && sameCells(known.cells, cells)) return known.row;
    const base = typeof note.props === "object" && note.props !== null && !Array.isArray(note.props) ? note.props : {};
    const row = { ...note, props: { ...base, ...cells } };
    made.set(note, { cells, row });
    return row;
  });
}
