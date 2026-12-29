// Tables as the text a program is given: comma separated, its first line the names of the columns. A program reads each row by those
// names (`rows("sales")` gives `{ month, sum }`), so every column gets one, and no two the same.

import { toCsv } from "../../pages/editor/tables/csv";

/** What is taken of a table: more than a picture can show, and small enough to stand in the file of an animation. */
export const MOST_ROWS = 1000;
export const MOST_CHARACTERS = 200_000;

export interface Csv {
  value: string;
  /** What was left out, in a sentence; null when all of it is there. */
  cut: string | null;
}

const COUNT = new Intl.NumberFormat("en-GB");

/** Names for the columns: a column without one is called by its place, and a name that comes again is numbered. */
export function columnNames(header: readonly string[]): string[] {
  const taken = new Set<string>();
  return header.map((words, i) => {
    const base = words.replace(/\s+/g, " ").trim() || `Column ${i + 1}`;
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    taken.add(name);
    return name;
  });
}

/** Cells as a program's text. Lines end with a plain line feed, so the text is the same after it was edited in a field. */
export function csvOf(header: readonly string[], rows: readonly (readonly string[])[]): Csv {
  const names = columnNames(header);
  const lines = [toCsv({ header: names, rows: [] })];
  let length = lines[0]!.length;
  for (const row of rows.slice(0, MOST_ROWS)) {
    // Short rows are filled up and long ones end with the last column, as a table on a page shows them.
    const line = toCsv({ header: names.map((_, i) => row[i]?.replace(/\r\n?/g, "\n") ?? ""), rows: [] });
    if (length + line.length + 1 > MOST_CHARACTERS) break;
    length += line.length + 1;
    lines.push(line);
  }
  const taken = lines.length - 1;
  return { value: lines.join("\n"), cut: taken < rows.length ? `Only the first ${COUNT.format(taken)} of ${COUNT.format(rows.length)} rows are taken.` : null };
}

/** The lines of a program's text, cell by cell, split as the program's own `rows()` splits them. */
export function readCsv(source: string): string[][] {
  const text = `${source.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n`;
  const first = text.split("\n")[0]!;
  const split = first.includes("\t") && !first.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted && c === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (c === '"') quoted = !quoted;
    else if (quoted || (c !== split && c !== "\n")) cell += c;
    else {
      row.push(cell.trim());
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    }
  }
  return rows;
}

/** Whether two texts give a program the same table, however their lines end. */
export function sameTable(a: string, b: string): boolean {
  if (a === b) return true;
  return JSON.stringify(readCsv(a)) === JSON.stringify(readCsv(b));
}
