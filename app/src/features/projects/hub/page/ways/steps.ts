// Where a key moves to among cards. Cards stand in lines: the rows of a grid,
// or the columns of a board. Pure.

export type Lines = readonly (readonly string[])[];

/** The rows a grid of `columns` draws for its groups; each group begins a row of its own. */
export function rowsOf(groups: Lines, columns: number): string[][] {
  const wide = Math.max(1, columns);
  return groups.flatMap((ids) => Array.from({ length: Math.ceil(ids.length / wide) }, (_, i) => ids.slice(i * wide, (i + 1) * wide)));
}

/** Lines a Page key skips in a grid, and cards in a column. */
const PAGE = 3;

function across(lines: Lines, line: number, at: number, by: number): string | null {
  const step = Math.sign(by);
  let to = line;
  for (let left = Math.abs(by), next = line + step; left > 0 && next >= 0 && next < lines.length; next += step) {
    if (lines[next]!.length === 0) continue;
    to = next;
    left--;
  }
  return to === line ? null : (lines[to]![Math.min(at, lines[to]!.length - 1)] ?? null);
}

/** The card a key goes to from `id`; null where the key is no move, or there is nothing further. `upright`: the lines are columns. */
export function stepTo(lines: Lines, id: string, key: string, upright: boolean): string | null {
  const line = lines.findIndex((ids) => ids.includes(id));
  if (line < 0) return null;
  const own = lines[line]!;
  const at = own.indexOf(id);
  if (upright) {
    if (key === "ArrowDown") return own[at + 1] ?? null;
    if (key === "ArrowUp") return own[at - 1] ?? null;
    if (key === "PageDown") return own[Math.min(at + PAGE, own.length - 1)]!;
    if (key === "PageUp") return own[Math.max(at - PAGE, 0)]!;
    if (key === "Home") return own[0]!;
    if (key === "End") return own.at(-1)!;
    return key === "ArrowRight" ? across(lines, line, at, 1) : key === "ArrowLeft" ? across(lines, line, at, -1) : null;
  }
  const flat = lines.flat();
  const i = flat.indexOf(id);
  if (key === "ArrowRight") return flat[i + 1] ?? null;
  if (key === "ArrowLeft") return flat[i - 1] ?? null;
  if (key === "Home") return flat[0]!;
  if (key === "End") return flat.at(-1)!;
  const by = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[key];
  return by === undefined ? null : across(lines, line, at, by);
}
