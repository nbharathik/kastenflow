// The numbers beside a chart: which chart they are of, the cell and the range picked, what is being typed, and the words that are no
// numbers. It is kept with the session and not in the view, which is taken away while something on the slide is dragged.
//
// The chart follows each key. The keys of one editing of a cell are one step of undo: the first makes the step, the others join it.

import type { Element } from "@kasten-slides/wasm";

import { rowsOfPaste } from "./clip.ts";
import { type Cell, cleared, heldIn, isHeld, keyOf, kindOf, pastedAt, putText, textAt, within } from "./cells.ts";
import type { EditorSession } from "../session/session.ts";
import type { Patch } from "../session/elements.ts";
import { type ChartTable, fit, insertCategory, insertSeries, removeCategory, removeSeries, setSeriesColor, tablePatch, typedNumber, withPlaces } from "../panels/format/composites/chart-data.ts";
import { shapeOf } from "../panels/format/composites/chart-shape.ts";
import { json, same } from "../panels/format/values.ts";

export type ChartElement = Extract<Element, { type: "chart" }>;

export interface Typing {
  text: string;
  /** The caret moves with the arrow keys (F2, Enter, a double click); without it they go to the next cell, as in a spreadsheet. */
  caret: boolean;
  /** Which editing of a cell this is: its keys are one step of undo. */
  run: number;
}

/** Words that stand where a number goes. The chart keeps the number it had, `was`; when that changes, the words are out of date. */
interface Odd {
  text: string;
  was: string;
}

export interface SheetState {
  /** The chart whose numbers are shown; null when none are. */
  id: string | null;
  /** The picked cell, and the other end of the range. */
  at: Cell;
  to: Cell;
  typing: Typing | null;
  odd: ReadonlyMap<string, Odd>;
  /** What the last paste or the last table left out. */
  note: string;
  /** Counts the times it was opened: the focus goes to the picked cell once for each. */
  opened: number;
  /** Something else has the window for a moment (the host's list of pages), and the sheet steps aside. */
  away: boolean;
}

const FIRST: Cell = { row: 1, col: 1 };
const CLOSED: SheetState = { id: null, at: FIRST, to: FIRST, typing: null, odd: new Map(), note: "", opened: 0, away: false };

/** That so many pasted cells are words where a number goes. */
const oddWords = (count: number): string => (count === 0 ? "" : count === 1 ? "1 cell holds no number." : `${count} cells hold no number.`);

/** The table of a chart as its grid shows it. */
export function tableOf(chart: ChartElement): ChartTable {
  const table = fit({ categories: chart.categories ?? [], series: chart.series });
  return isPoints(chart) ? withPlaces(table) : table;
}

export const isPoints = (chart: ChartElement): boolean => shapeOf(chart) === "scatter";

/** The one chart that is selected and can be changed. */
export function chosenChart(session: EditorSession): ChartElement | null {
  const [id, ...others] = session.state.selection;
  if (id === undefined || others.length > 0) return null;
  const [element] = session.elements.find([id]);
  return element?.type === "chart" && !element.locked ? element : null;
}

export class ChartSheet {
  private current = CLOSED;
  private readonly listeners = new Set<() => void>();
  private stop: (() => void) | null = null;
  private runs = 0;
  private greeted = 0;
  /** The step of undo the last key made, and the revision after it: the next key of the same run joins it when nothing came between. */
  private last: { run: number; revision: number } | null = null;

  constructor(private readonly s: EditorSession) {}

  get state(): SheetState {
    return this.current;
  }
  getSnapshot = (): SheetState => this.current;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private set(change: Partial<SheetState>): void {
    this.current = { ...this.current, ...change };
    for (const listener of [...this.listeners]) listener();
  }

  /** The chart whose numbers are shown, while it is on the slide. */
  get chart(): ChartElement | null {
    const { id } = this.current;
    const [found] = id === null ? [] : this.s.elements.find([id]);
    return found?.type === "chart" ? found : null;
  }

  open(id: string): void {
    this.stop?.();
    // Another thing picked, or another slide: these numbers are not what is looked at any more.
    this.stop = this.s.subscribe(() => {
      const { selection } = this.s.state;
      if (selection.length !== 1 || selection[0] !== this.current.id || !this.chart) this.close();
    });
    this.set({ ...CLOSED, id, opened: this.current.opened + 1 });
  }

  /** Whether the sheet was opened since this was last asked: then it takes the focus, and not when it is only back after a drag. */
  takeOpening(): boolean {
    const fresh = this.greeted !== this.current.opened;
    this.greeted = this.current.opened;
    return fresh;
  }

  close(): void {
    if (this.current.id === null) return;
    this.stop?.();
    this.stop = null;
    this.set({ ...CLOSED, opened: this.current.opened });
  }

  setAway(away: boolean): void {
    this.set({ away });
  }

  say(note: string): void {
    this.set({ note });
  }

  /** The words shown in a cell: what is typed, words that are no number, or what the chart holds. */
  shown(table: ChartTable, at: Cell): { text: string; odd: boolean } {
    const held = textAt(table, at);
    const odd = this.current.odd.get(keyOf(at));
    return odd && odd.was === held ? { text: odd.text, odd: true } : { text: held, odd: false };
  }

  /** What there is to say of the picked cell, or of the last paste: that a word stands where a number goes. */
  says(chart: ChartElement): string {
    const { at, typing, note } = this.current;
    const table = tableOf(chart);
    const picked = this.shown(table, at);
    return picked.odd && !typing ? `“${picked.text}” is not a number. The chart has ${textAt(table, at) || "nothing"} here.` : note;
  }

  pick(at: Cell, extend = false): void {
    this.leave();
    const chart = this.chart;
    if (!chart) return;
    const cell = within(tableOf(chart), at);
    this.set(extend ? { to: cell } : { at: cell, to: cell });
  }

  /** Opens the picked cell with the caret in what it holds. */
  edit(): void {
    const chart = this.chart;
    const { at, typing } = this.current;
    if (!chart || kindOf(at, isPoints(chart)) === "corner") return;
    if (typing) this.set({ typing: { ...typing, caret: true } });
    else this.set({ to: at, typing: { text: this.shown(tableOf(chart), at).text, caret: true, run: ++this.runs } });
  }

  /** The words of the picked cell are these now. The chart follows; a number that is not one yet leaves it at the last that was. */
  type(text: string): void {
    const chart = this.chart;
    const { at } = this.current;
    if (!chart || kindOf(at, isPoints(chart)) === "corner") return;
    const typing = this.current.typing ?? { text, caret: false, run: ++this.runs };
    this.set({ to: at, note: "", typing: { ...typing, text } });
    const next = putText(tableOf(chart), at, text, isPoints(chart));
    if (next) this.write(next, typing.run);
  }

  /** Ends the typing. An emptied number is 0; words that are no number stay where they are, and are shown as such. */
  leave(): void {
    const { typing, at } = this.current;
    if (!typing) return;
    const chart = this.chart;
    const odd = new Map(this.current.odd);
    odd.delete(keyOf(at));
    if (chart && kindOf(at, isPoints(chart)) === "number" && typedNumber(typing.text) === null) {
      const table = tableOf(chart);
      if (typing.text.trim() !== "") odd.set(keyOf(at), { text: typing.text.trim(), was: textAt(table, at) });
      else if (isHeld(table, at)) this.write(putText(table, at, "0", isPoints(chart)) ?? table, typing.run);
    }
    this.set({ typing: null, odd });
  }

  /** Empties the picked cells, in one step of undo. */
  clear(): void {
    const chart = this.chart;
    if (!chart) return;
    const { at, to } = this.current;
    const table = tableOf(chart);
    const odd = new Map(this.current.odd);
    for (const cell of heldIn(table, at, to)) odd.delete(keyOf(cell));
    odd.delete(keyOf(at));
    this.set({ odd, note: "" });
    this.write(cleared(table, at, to, isPoints(chart)));
  }

  /** The picked cells as rows of words. */
  copied(): string[][] {
    const chart = this.chart;
    if (!chart) return [];
    const table = tableOf(chart);
    const rows = new Map<number, string[]>();
    for (const cell of heldIn(table, this.current.at, this.current.to)) rows.set(cell.row, [...(rows.get(cell.row) ?? []), this.shown(table, cell).text]);
    return [...rows.values()];
  }

  /** Puts what is on the clipboard in at the picked cell, in one step of undo. Answers whether there was anything to put. */
  paste(contents: { text: string; html: string }): boolean {
    const chart = this.chart;
    const rows = chart ? rowsOfPaste(contents) : [];
    if (!chart || rows.length === 0) return false;
    this.leave();
    const { table, odd, left } = pastedAt(tableOf(chart), this.current.at, rows, isPoints(chart));
    this.write(table);
    const marks = new Map(this.current.odd);
    for (const { at, text } of odd) marks.set(keyOf(at), { text, was: textAt(table, at) });
    this.set({ odd: marks, note: [left, oddWords(odd.length)].filter(Boolean).join(" ") });
    return true;
  }

  /** Puts in or takes away a whole row or column; words that are no number move with their cells. */
  lines(what: "row" | "col", how: "insert" | "remove", index: number): void {
    this.leave();
    const chart = this.chart;
    if (!chart) return;
    const table = tableOf(chart);
    const next =
      what === "row"
        ? how === "insert" ? insertCategory(table, index - 1, isPoints(chart)) : removeCategory(table, index - 1)
        : how === "insert" ? insertSeries(table, index - 1) : removeSeries(table, index - 1);
    const odd = new Map<string, Odd>();
    for (const [key, mark] of this.current.odd) {
      const [row = 0, col = 0] = key.split(",").map(Number);
      const cell = { row, col };
      if (how === "remove" && cell[what] === index) continue;
      if (cell[what] >= index) cell[what] += how === "insert" ? 1 : -1;
      odd.set(keyOf(cell), mark);
    }
    if (!this.write(next)) return;
    this.set({ odd, note: "" });
    this.pick(this.current.at);
  }

  colour(series: number, color: string | null): void {
    const chart = this.chart;
    if (chart) this.write(setSeriesColor(tableOf(chart), series, color));
  }

  undo(redo = false): void {
    this.leave();
    if (redo) this.s.redo();
    else this.s.undo();
  }

  /** Writes the table in the chart: a step of undo of its own, or part of the one the last key of the same `run` made. Answers whether the chart changed. */
  private write(table: ChartTable, run?: number): boolean {
    const chart = this.chart;
    if (!chart || chart.locked) return false;
    const patch: Patch = tablePatch(chart, table);
    if (same(patch.categories, json(chart.categories ?? [])) && same(patch.series, json(chart.series))) return false;
    const joined = run !== undefined && this.last?.run === run && this.last.revision === this.s.state.revision;
    const input = { slide: this.s.state.slideId, patches: [{ id: chart.id, patch }] };
    const done = this.s.run(() => (joined ? this.s.core.applyIntoLast("patch_elements", input) : this.s.core.apply("patch_elements", input)));
    const changed = done !== undefined && Object.keys(done.changes.slides).length > 0;
    // Only a key that made a step can be joined: joining after one that made none would change the step before it.
    if (run !== undefined && (changed || joined)) this.last = { run, revision: this.s.state.revision };
    return changed;
  }
}

const sheets = new WeakMap<EditorSession, ChartSheet>();

/** The numbers beside a chart, of this session. */
export function sheetOf(session: EditorSession): ChartSheet {
  let sheet = sheets.get(session);
  if (!sheet) sheets.set(session, (sheet = new ChartSheet(session)));
  return sheet;
}
