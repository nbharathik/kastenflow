// Finding words in what a terminal printed. A long line is wrapped over
// several rows; it is searched as the one line it is, and a match is given as
// the emulator picks text: the cell it starts in, and how many cells it covers.

export interface Cells {
  getWidth(): number;
  getChars(): string;
}

export interface Row {
  readonly isWrapped: boolean;
  readonly length: number;
  getCell(x: number): Cells | undefined;
  translateToString(trimRight?: boolean, startColumn?: number, endColumn?: number): string;
}

/** The part of the emulator's buffer that is read. */
export interface Rows {
  readonly length: number;
  getLine(y: number): Row | undefined;
}

export interface Match {
  row: number;
  col: number;
  cells: number;
}

/** More than this is not counted: a letter found everywhere would hold up the window. */
export const MOST = 2000;

/** The rows of the line that starts at `from`, and its text. A row that goes on in the next one is taken with its spaces.
 * It stops one row after `most`, so that a longer line can be told. */
export function lineAt(rows: Rows, from: number, most = Infinity): { text: string; rows: Row[] } {
  const own: Row[] = [];
  let text = "";
  for (let y = from; y <= from + most; y++) {
    const row = rows.getLine(y);
    if (!row || (y > from && !row.isWrapped)) break;
    own.push(row);
    text += row.translateToString(!rows.getLine(y + 1)?.isWrapped);
  }
  return { text, rows: own };
}

/** The row on which the line that row `y` belongs to starts; null when that is more than `most` rows up. */
export function startOf(rows: Rows, y: number, most: number): number | null {
  let at = y;
  while (at > 0 && rows.getLine(at)?.isWrapped) if (y - --at > most) return null;
  return at;
}

/** For each place in a line's text, the cell it stands in, counted from the line's start; and one more for its end. */
export function cellsOf(line: readonly Row[], cols: number): number[] {
  const at: number[] = [];
  let end = 0;
  line.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const cell = row.getCell(x);
      const width = cell?.getWidth() ?? 1;
      // The second half of a wide letter holds nothing of its own.
      if (width === 0) continue;
      const letters = cell?.getChars().length || 1;
      for (let i = 0; i < letters; i++) at.push(y * cols + x);
      end = y * cols + x + width;
    }
  });
  at.push(end);
  return at;
}

export function findAll(rows: Rows, query: string, cols: number): Match[] {
  const wanted = query.toLowerCase();
  const found: Match[] = [];
  if (!wanted) return found;
  for (let y = 0; y < rows.length && found.length < MOST; ) {
    const line = lineAt(rows, y);
    const low = line.text.toLowerCase();
    // A few letters change their length as they are made small: such a line is searched as it is.
    const text = low.length === line.text.length ? low : line.text;
    let cells: number[] | null = null;
    for (let at = text.indexOf(wanted); at >= 0 && found.length < MOST; at = text.indexOf(wanted, at + wanted.length)) {
      cells ??= cellsOf(line.rows, cols);
      const start = cells[at] ?? 0;
      const end = cells[at + wanted.length] ?? start + wanted.length;
      found.push({ row: y + Math.floor(start / cols), col: start % cols, cells: Math.max(1, end - start) });
    }
    y += Math.max(1, line.rows.length);
  }
  return found;
}

/** The match to show first: the last one in sight or above it, as the newest lines are at the end. */
export function nearest(matches: readonly Match[], bottom: number): number {
  const at = matches.findLastIndex((m) => m.row <= bottom);
  return at < 0 ? 0 : at;
}

/** All that was printed, wrapped lines as one, without the empty rows at the end. */
export function wholeText(rows: Rows): string {
  const lines: string[] = [];
  for (let y = 0; y < rows.length; ) {
    const line = lineAt(rows, y);
    lines.push(line.text.trimEnd());
    y += Math.max(1, line.rows.length);
  }
  return lines.join("\n").trimEnd();
}
