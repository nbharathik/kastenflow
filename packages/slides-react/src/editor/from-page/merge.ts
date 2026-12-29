// Bringing something on a slide up to date with its page and keeping what was done to it by hand. Three things are compared: what the page
// said when it was made (`was`), what the slide says now (`now`), and what the page says now (`next`). What the page did not change stays as
// it is on the slide; what it did change gets the page's words in the slide's own look; what was added by hand stays where it was added.

import type { Paragraph, Run, TableCell, TableEl, TableRow } from "@kasten-slides/wasm";

/** For each of `to`, which of `from` it is: those that are the same in order, then what stands between two of those one by one. -1 for none. */
export function align(from: readonly string[], to: readonly string[]): number[] {
  const [n, m] = [from.length, to.length];
  // The longest run of the same things in the same order, from the end.
  const best = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i]![j] = from[i] === to[j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
  const out = new Array<number>(m).fill(-1);
  let [i, j, gapI, gapJ] = [0, 0, 0, 0];
  const pair = () => {
    for (let a = gapI, b = gapJ; a < i && b < j; a++, b++) out[b] = a;
  };
  while (i < n && j < m) {
    if (from[i] === to[j] && best[i]![j] === best[i + 1]![j + 1]! + 1) {
      pair();
      out[j++] = i++;
      [gapI, gapJ] = [i, j];
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
    else j++;
  }
  [i, j] = [n, m];
  pair();
  return out;
}

export interface Ways<T> {
  key(one: T): string;
  /** The page changed one that is on the slide. */
  changed(was: T, now: T, next: T): T;
  /** The page has one more; `beside` is the one before it, whose look it takes. */
  added(next: T, beside: { was: T; now: T } | null): T;
}

/** The slide's list with what the page changed in it. */
export function merge<T>(was: readonly T[], now: readonly T[], next: readonly T[], { key, changed, added }: Ways<T>): T[] {
  const [oldKeys, newKeys] = [was.map(key), next.map(key)];
  /** For each of `was`, which of `now` it is. */
  const onSlide = align(now.map(key), oldKeys);
  const toWas = align(oldKeys, newKeys);
  const known = new Set(onSlide);
  const used = new Set<number>();
  const out: T[] = [];
  const byHand = (from: number) => {
    for (let k = from; k < now.length && !known.has(k) && !used.has(k); k++) {
      used.add(k);
      out.push(now[k] as T);
    }
  };
  byHand(0);
  let beside: { was: T; now: T } | null = null;
  next.forEach((one, j) => {
    const i = toWas[j] as number;
    const k = i < 0 ? -1 : (onSlide[i] as number);
    if (i >= 0 && k >= 0) {
      const pair: { was: T; now: T } = { was: was[i] as T, now: now[k] as T };
      out.push(oldKeys[i] === newKeys[j] ? pair.now : changed(pair.was, pair.now, one));
      beside = pair;
      byHand(k + 1);
    } else if (i < 0 || oldKeys[i] !== newKeys[j]) out.push(added(one, beside));
    // The last case, the page's own and unchanged but not on the slide, was taken off by hand and stays off.
  });
  // Added by hand after something that the page no longer has.
  now.forEach((one, k) => !known.has(k) && !used.has(k) && out.push(one));
  return out;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What a run says and not how it looks. */
const SAID = new Set(["t", "link", "field", "math"]);

/** A look that all the words of a paragraph have. */
function shared(runs: readonly Run[]): Record<string, unknown> {
  const [first, ...rest] = runs.filter((run) => run.t !== "") as unknown as Record<string, unknown>[];
  if (!first) return {};
  return Object.fromEntries(Object.entries(first).filter(([name, value]) => !SAID.has(name) && rest.every((run) => same(run[name], value))));
}

/** The page's paragraph in the look that the slide's was given by hand: how it is set, and what all of its words have. */
function dressed(next: Paragraph, was: Paragraph, now: Paragraph): Paragraph {
  const out: Record<string, unknown> = { ...next };
  const [before, after] = [was as unknown as Record<string, unknown>, now as unknown as Record<string, unknown>];
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (name === "runs" || same(before[name], after[name])) continue;
    if (after[name] == null) delete out[name];
    else out[name] = after[name];
  }
  const [had, has] = [shared(was.runs), shared(now.runs)];
  const given = Object.fromEntries(Object.entries(has).filter(([name, value]) => !same(had[name], value)));
  return { ...out, runs: next.runs.map((run) => ({ ...run, ...given })) } as Paragraph;
}

/** One paragraph for each step of a build: a new line has none of its own. */
const withoutStep = ({ step: _step, ...rest }: Paragraph): Paragraph => rest;

export const mergeParagraphs = (was: readonly Paragraph[], now: readonly Paragraph[], next: readonly Paragraph[]): Paragraph[] =>
  merge(was, now, next, {
    key: (paragraph) => paragraph.runs.map((run) => run.t).join(""),
    changed: (before, here, page) => dressed(page, before, here),
    added: (page, beside) => (beside ? dressed(page, withoutStep(beside.was), withoutStep(beside.now)) : page),
  });

export const wordsOfRow = (row: TableRow): string => JSON.stringify(row.cells.map((cell) => cell.text.paragraphs.map((p) => p.runs.map((run) => run.t).join(""))));

const cellsLike = (was: TableRow, now: TableRow, next: TableRow): TableRow => ({
  ...now,
  cells: next.cells.map((cell, i): TableCell => {
    const [before, here] = [was.cells[i], now.cells[i]];
    return before && here ? { ...here, text: { ...here.text, paragraphs: mergeParagraphs(before.text.paragraphs, here.text.paragraphs, cell.text.paragraphs) } } : cell;
  }),
});

/** What to change of a table: its rows, and its columns when the page has more or fewer. */
export function mergeTable(was: TableEl, now: TableEl, next: TableEl): Pick<TableEl, "rows" | "columns"> {
  const joined = now.rows.some((row) => row.cells.some((cell) => (cell.colSpan ?? 1) > 1 || (cell.rowSpan ?? 1) > 1));
  const alike = [was, now, next].every((table) => table.columns.length === next.columns.length);
  if (joined || !alike) {
    // Cells that were joined, or another number of columns: there is no telling which cell is which.
    const [mine, theirs] = [now, next].map((table) => table.columns.reduce((sum, w) => sum + w, 0) || 1) as [number, number];
    return { rows: next.rows, columns: next.columns.map((w) => Math.round((w * mine * 100) / theirs) / 100) };
  }
  const rows = merge(was.rows, now.rows, next.rows, {
    key: wordsOfRow,
    changed: cellsLike,
    added: (row, beside) => (beside && beside.now !== now.rows[0] ? cellsLike(beside.was, beside.now, row) : row),
  });
  return { rows, columns: now.columns };
}
