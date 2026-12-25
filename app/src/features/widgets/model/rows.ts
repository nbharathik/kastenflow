// The rows a table or chart has of its own, with the columns worked out from the others.

import { slug } from "./names";
import type { Env, Outcome } from "./sums";
import { calcOf, evaluate } from "./sums";
import { all, cells, one } from "./table";
import type { Part, Value } from "./types";
import { numberOf } from "./values";

export interface Rows {
  /** The titles of the columns, the worked out ones last. */
  titles: string[];
  /** How many of them are written, not worked out. */
  written: number;
  rows: Outcome[][];
}

/** What a cell stands for in a sum: a number when it is one, nothing when it is empty. */
export function cellValue(text: string): Value {
  return text.trim() === "" ? null : (numberOf(text) ?? text);
}

/** Puts the columns of `calc` behind rows that are there already. A name that is no column of the row is looked for in `outer`, the rest of the widget. */
export function withCalcs(written: readonly string[], rows: readonly (readonly Value[])[], calcs: readonly string[], today: string, outer?: Omit<Env, "today">): Rows {
  const made = calcs.map(calcOf).filter((calc) => calc !== null);
  const titles = [...written, ...made.map((calc) => calc.title)];
  const names = titles.map(slug);
  const full = rows.map((row) => {
    const done: Outcome[] = written.map((_, index) => ({ value: row[index] ?? null }));
    // A worked out column may use those before it.
    const env: Env = {
      today,
      get(name) {
        const found = done[names.indexOf(name)];
        return found ? ("value" in found ? found.value : undefined) : outer?.get(name);
      },
      column: (table, column) => outer?.column(table, column),
      title: (name) => titles[names.indexOf(name)] ?? outer?.title?.(name),
      why(name) {
        const found = done[names.indexOf(name)];
        if (found) return "problem" in found ? found.problem : undefined;
        return outer?.why?.(name) ?? (names.includes(name) ? `The column “${name}” stands after this one` : `There is no column “${name}”`);
      },
    };
    for (const calc of made) done.push(evaluate(calc.formula, env));
    return done;
  });
  return { titles, written: written.length, rows: full };
}

/** The rows written in the part itself. A row longer than the titles gets columns without one. */
export function tableOf(part: Part, today: string, outer?: Omit<Env, "today">): Rows {
  const titles = cells(one(part, "columns") ?? "");
  const rows = all(part, "row").map(cells);
  const width = rows.reduce((most, row) => Math.max(most, row.length), titles.length);
  while (titles.length < width) titles.push("");
  return withCalcs(titles, rows.map((row) => row.map(cellValue)), all(part, "calc"), today, outer);
}

/** The columns by their names, as a table tells them to the sums. The first of two equal names wins, as with parts. */
export function columnsOf(table: Rows): Record<string, Value> {
  const columns = new Map<string, Value>();
  for (const [index, title] of table.titles.entries()) {
    const name = slug(title);
    if (name === "" || columns.has(name)) continue;
    const values = table.rows.map((row) => {
      const cell = row[index];
      return cell && "value" in cell ? cell.value : null;
    });
    columns.set(name, values);
  }
  return Object.fromEntries(columns);
}
