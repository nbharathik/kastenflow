// Undo and redo for one board: each gesture's batch, once the core has it,
// leaves its inverse on the undo stack (model/invert.ts). Undoing sends that
// inverse as a new batch and keeps its own inverse for redo. What somebody
// else changed since is left out of it (model/still-mine.ts), and a step the
// core refuses goes back on its stack. Nothing is ever taken from git's
// history; undo is just more edits.

import type { BoardChange } from "../../../../lib/vault/types";
import type { BoardDoc } from "../model/apply";
import { invert } from "../model/invert";
import { asLeft, leftBoth, leftOn, settable, stillMine, type Kept, type Left } from "../model/still-mine";
import type { Applied, BoardQueue } from "./queue";
import type { WindowStep } from "./window-step";

/** What goes along with a step beside the board's own changes: the note made for a new card. */
export interface Beside {
  /** The step was taken back. */
  undone(): Promise<void>;
  /** It is about to be done again; false when it cannot be. */
  redone(): Promise<boolean>;
}

interface Entry {
  beside?: Beside;
  /** A step of the window's: nothing on the board changed with it. */
  window?: WindowStep;
  changes: BoardChange[];
  /** What the batch left of the things its undo touches. */
  left: Left;
  /** Batches with the same group, one right after the other, undo as one. */
  group?: string;
  at: number;
  /** Counts up: the stacks are in this order. */
  n: number;
}

export interface CommitOptions {
  /** Joins this batch's undo with the previous one's when both share the group. */
  group?: string;
  /** Joins only within this many milliseconds of the previous batch. */
  within?: number;
  /** What is taken back and done again with it. */
  beside?: Beside;
  /** False for a batch that is not the person's edit (a page-map sync): it is saved but leaves the stacks alone. */
  record?: boolean;
}

/** What came of an undo or a redo. */
export interface Stepped {
  /** Whether it changed the board. */
  did: boolean;
  /** What it left alone, because somebody changed it since. */
  kept: Kept[];
  /** The things it put on the board again. */
  back?: string[];
  /** Notes were made or put away with it. */
  notes?: boolean;
}

const MAX = 200;
const NOTHING: Stepped = { did: false, kept: [] };

/** `change` with the files it names where they are now. */
function followed(change: BoardChange, moves: ReadonlyMap<string, string>): BoardChange {
  if (change.kind !== "restore" && change.kind !== "swap") return change;
  const nodes = change.nodes.map((node) => {
    const to = typeof node.file === "string" ? moves.get(node.file) : undefined;
    return to === undefined ? node : { ...node, file: to };
  });
  if (change.kind === "restore" || !change.made) return { ...change, nodes };
  return { ...change, nodes, made: change.made.map((note) => ({ ...note, path: moves.get(note.path) ?? note.path })) };
}

export class BoardHistory {
  private readonly stacks: { undo: Entry[]; redo: Entry[] } = { undo: [], redo: [] };
  private pushed = 0;
  private turn: Promise<void> = Promise.resolve();

  constructor(
    private readonly queue: BoardQueue,
    private readonly changed: () => void = () => {},
    private readonly now: () => number = Date.now,
  ) {}

  get canUndo(): boolean {
    return this.stacks.undo.length > 0;
  }

  get canRedo(): boolean {
    return this.stacks.redo.length > 0;
  }

  /** Names the step Ctrl+Z would take back now, to tell whether it is still that one. */
  get last(): number {
    return this.stacks.undo.at(-1)?.n ?? 0;
  }

  /** Whether what an undo would take back is this group. */
  isLast(group: string): boolean {
    return this.stacks.undo.at(-1)?.group === group;
  }

  /** Sends a gesture's changes; resolves with what the core made. */
  async commit(changes: BoardChange[], options: CommitOptions = {}): Promise<Applied> {
    const applied = await this.queue.send(changes);
    if (options.record === false) return applied;
    this.stacks.redo = [];
    this.push(this.stacks.undo, applied, options);
    return applied;
  }

  /** A step that was not made with a batch, like the ideas of a brainstorm: `beside` alone takes it back, and it is not done again. */
  add(beside: Beside): void {
    this.stacks.redo = [];
    this.keep(this.stacks.undo, { changes: [], left: leftOn(this.queue.doc, []), beside, at: this.now(), n: ++this.pushed });
    this.changed();
  }

  /** Remembers what was just done to something that is not on the board (window-step.ts). */
  alongside(step: WindowStep): void {
    this.stacks.redo = [];
    this.keep(this.stacks.undo, { changes: [], left: leftOn(this.queue.doc, []), window: step, at: this.now(), n: ++this.pushed });
    this.changed();
  }

  undo(): Promise<Stepped> {
    const { refused } = this.queue;
    return this.inTurn(() => this.step("undo", "redo", refused));
  }

  redo(): Promise<Stepped> {
    const { refused } = this.queue;
    return this.inTurn(() => this.step("redo", "undo", refused));
  }

  /** One step after the other, each with the note that goes along with it: a second one pressed fast may build on the first. */
  private inTurn<T>(step: () => Promise<T>): Promise<T> {
    const run = this.turn.then(step);
    // Only the order is kept here; a step's own failure is its caller's.
    this.turn = run.then(() => {}, () => {});
    return run;
  }

  /** Files got other paths: a step that puts a card back puts back the one of the note as it is called now. */
  follow(moves: ReadonlyMap<string, string>): void {
    for (const stack of [this.stacks.undo, this.stacks.redo]) for (const entry of stack) entry.changes = entry.changes.map((change) => followed(change, moves));
  }

  /** Takes the last step back for good, when it is still `group`'s: nothing is left to do again. */
  takeBack(group: string): Promise<boolean> {
    return this.inTurn(() => this.takenBack(group));
  }

  private async takenBack(group: string): Promise<boolean> {
    await this.queue.idle();
    const entry = this.stacks.undo.at(-1);
    if (entry?.group !== group) return false;
    this.stacks.undo.pop();
    this.changed();
    const settle = (now: BoardDoc) => stillMine(now, entry.changes, entry.left).changes;
    try {
      await this.queue.send(settle(this.queue.doc), settle);
    } catch (err) {
      this.putBack("undo", entry);
      throw err;
    }
    await entry.beside?.undone();
    return true;
  }

  /** Forgets both stacks, after the board was read again from disk. */
  clear(): void {
    this.stacks.undo = [];
    this.stacks.redo = [];
    this.changed();
  }

  private async step(from: "undo" | "redo", to: "undo" | "redo", refused: number): Promise<Stepped> {
    // What is on its way lands on the stacks first.
    await this.queue.idle();
    // The gesture it was meant for was refused: there is nothing of it to take back.
    if (refused !== this.queue.refused) return NOTHING;
    const entry = this.stacks[from].pop();
    if (!entry) return NOTHING;
    this.changed();
    if (entry.window) {
      const came = await entry.window[from]();
      // Taken back by its notice already: the step before it is meant.
      if (came === "gone") return this.step(from, to, refused);
      if (came === "failed") return this.putBack(from, entry), NOTHING;
      this.keep(this.stacks[to], { ...entry, n: ++this.pushed });
      this.changed();
      return NOTHING;
    }
    let kept: Kept[] = [];
    const settle = (now: BoardDoc) => {
      const mine = stillMine(now, entry.changes, entry.left);
      kept = mine.kept;
      return mine.changes;
    };
    try {
      if (from === "redo" && entry.beside && !(await entry.beside.redone())) return NOTHING;
      const applied = await this.queue.send(settle(this.queue.doc), settle);
      this.push(this.stacks[to], applied, { beside: entry.beside });
      if (from === "undo") await entry.beside?.undone();
      const back = applied.changes.flatMap((change) => (change.kind === "restore" ? change.nodes.map((node) => String(node.id)) : []));
      return { did: applied.changes.length > 0, kept, ...(back.length > 0 ? { back } : {}), ...(applied.turned ? { notes: true } : {}) };
    } catch (err) {
      // It did not happen, so it is there to try again, unless it can never work: then it would only bar the steps before it.
      if (entry.changes.every((change) => settable(change, entry.left))) this.putBack(from, entry);
      throw err;
    }
  }

  /** Puts a step back at its place among the others. */
  private putBack(from: "undo" | "redo", entry: Entry): void {
    const stack = this.stacks[from];
    const after = stack.findIndex((other) => other.n > entry.n);
    stack.splice(after < 0 ? stack.length : after, 0, entry);
    this.changed();
  }

  private push(stack: Entry[], applied: Applied, { group, within, beside }: CommitOptions): void {
    const changes = invert(applied.before, applied.changes, applied.made, applied.taken, applied.turned);
    if (changes.length === 0) return this.changed();
    const left = leftOn(applied.after, changes);
    const top = stack[stack.length - 1];
    const at = this.now();
    const joins =
      group !== undefined &&
      top?.group === group &&
      (within === undefined || at - top.at <= within) &&
      // Had somebody changed the thing in between, undoing both as one would take that back too.
      asLeft(applied.before, top.left);
    if (joins) {
      // A thing nudged along goes back to where it was first: the stops on the way are left out.
      const placed = new Set(top.changes.map((change) => (change.kind === "place" ? change.id : null)));
      const needed = changes.filter((change) => change.kind !== "place" || change.width !== undefined || !placed.has(change.id));
      stack[stack.length - 1] = { changes: [...needed, ...top.changes], left: leftBoth(top.left, left), beside: top.beside ?? beside, group, at, n: top.n };
    } else {
      this.keep(stack, { changes, left, beside, group, at, n: ++this.pushed });
    }
    this.changed();
  }

  private keep(stack: Entry[], entry: Entry): void {
    stack.push(entry);
    if (stack.length > MAX) stack.shift();
  }
}
