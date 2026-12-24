// Undo from anywhere: the last things done in this window that can be taken
// back, the newest first, for Ctrl+Z where nothing being edited has an undo
// of its own (text, a whiteboard, a deck), and for the palette's "Undo: …".
//
// A notice with an Undo is a step here by itself (store.ts): `toast` takes the
// action, and its button and the key run the same step, once. A step looks
// first whether what it changed is still as it left it, and leaves it alone
// and says so when it is not. Undoing something can often be done again: an
// undo that offers an Undo of its own (renaming back is a rename) is that
// way, and `again` names one for the rest.
//
// The list is this window's memory of this vault, not history: the vault
// keeps every version whatever happens here.

import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import { flushOpenPage } from "./page/open-page";
import { useWorkspace } from "./store";
import { NotUndone, takeBack } from "./take-back";
import { noteAt } from "./tree";

/** How to take one thing back. */
export interface UndoAction {
  /** Takes it back. False, null or an error when that did not work. */
  run: () => unknown;
  /** Whether it still can be: nothing changed since what `run` would change. */
  fits?: () => boolean | Promise<boolean>;
  /** Does it again, where doing it a second time is safe. */
  again?: () => unknown;
  /** Whether it can be done again: things are as they were before it. */
  fitsAgain?: () => boolean | Promise<boolean>;
}

export interface Step extends UndoAction {
  id: number;
  /** What was done, in the notice's words. */
  text: string;
}

/** Steps kept in each direction. */
export const STEPS = 20;

interface UndoState {
  /** Done, the latest last. */
  done: Step[];
  /** Taken back, the latest last. */
  undone: Step[];
}

export const useUndo = create<UndoState>()(() => ({ done: [], undone: [] }));

type Way = "done" | "undone";

let nextId = 1;
/** The step that is running, and the way back it offered meanwhile. */
let running: { way: Way; offered: Step | null } | null = null;
/** The one that runs, and those asked for since: one at a time, in that order. */
let line: Promise<unknown> | null = null;

const push = (way: Way, step: Step) => useUndo.setState((s) => ({ [way]: [...s[way], step].slice(-STEPS) }));
const drop = (way: Way, id: number) => useUndo.setState((s) => ({ [way]: s[way].filter((step) => step.id !== id) }));

/** Remembers something just done, and forgets what could have been done again: it would no longer follow. */
export function remember(text: string, action: UndoAction): Step {
  const { run, fits, again, fitsAgain } = action;
  const step: Step = { id: nextId++, text, run, fits, again, fitsAgain };
  push("done", step);
  useUndo.setState({ undone: [] });
  return step;
}

/** Forgets every step: they belong to the vault that was open. */
export const forgetSteps = (): void => useUndo.setState({ done: [], undone: [] });

/** The button for a notice whose action is "Undo". While a step runs, the notice is about that step, and its way back is
 * the opposite of it: after an undo the button is "Redo". */
export function offered(text: string, action: UndoAction): { step: number; action: { label: string; run: () => Promise<void> } } {
  if (!running) {
    const { id } = remember(text, action);
    return { step: id, action: { label: "Undo", run: () => undoStep(id) } };
  }
  const { run, fits, again, fitsAgain } = action;
  const id = nextId++;
  running.offered = { id, text, run, fits, again, fitsAgain };
  return { step: id, action: running.way === "done" ? { label: "Redo", run: () => redoStep(id) } : { label: "Undo", run: () => undoStep(id) } };
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What a step becomes once it ran: the same thing, the other way. */
function opposite(step: Step, fromNotice: Step | null): Step | null {
  if (fromNotice) return { ...fromNotice, text: step.text };
  if (!step.again) return null;
  // Without a check of its own the way back is only offered while nothing else was done, which the list sees to.
  return { id: nextId++, text: step.text, run: step.again, fits: step.fitsAgain, again: step.run, fitsAgain: step.fits };
}

async function take(way: Way, id: number | null): Promise<void> {
  const from = useUndo.getState()[way];
  const step = id === null ? from.at(-1) : from.find((s) => s.id === id);
  const { toast } = useWorkspace.getState();
  const word = way === "done" ? "undo" : "do again";
  if (!step) return toast(id === null ? `Nothing to ${word}` : "That can no longer be undone here. Its earlier version is in the history.");
  drop(way, step.id);
  // Its notice goes with it, whichever way it was asked for.
  for (const t of useWorkspace.getState().toasts) if (t.step === step.id) useWorkspace.getState().dismiss(t.id);

  running = { way, offered: null };
  const newest = () => useWorkspace.getState().toasts.at(-1)?.id ?? 0;
  const before = newest();
  let worked = false;
  let back: Step | null = null;
  try {
    const fits = step.fits?.() ?? true;
    if (!(typeof fits === "boolean" ? fits : await fits)) {
      return toast(`Not ${way === "done" ? "undone" : "done again"}, because it changed since: ${step.text}`, "failed");
    }
    const result = await step.run();
    worked = result !== false && result !== null;
    if (worked) back = opposite(step, running.offered);
  } catch (err) {
    toast(message(err), "failed");
  } finally {
    running = null;
  }
  const other: Way = way === "done" ? "undone" : "done";
  if (back) push(other, back);
  // What was undone earlier rests on this one: with no way back to it, that is gone too.
  else if (way === "done") useUndo.setState({ undone: [] });
  if (!worked || newest() !== before) return;
  const said = `${way === "done" ? "Undone" : "Done again"}: ${step.text}`;
  toast(said, back ? { label: way === "done" ? "Redo" : "Undo", step: back.id, run: () => (way === "done" ? redoStep(back.id) : undoStep(back.id)) } : undefined);
}

function queued(way: Way, id: number | null): Promise<void> {
  const mine = line ? line.then(() => take(way, id)) : take(way, id);
  const last = mine.finally(() => {
    if (line === last) line = null;
  });
  line = last;
  return mine;
}

export const undoLast = (): Promise<void> => queued("done", null);
export const redoLast = (): Promise<void> => queued("undone", null);
export const undoStep = (id: number): Promise<void> => queued("done", id);
export const redoStep = (id: number): Promise<void> => queued("undone", id);

/** Whether a step can still be taken back. */
export const canUndo = (id: number | undefined): boolean => useUndo.getState().done.some((s) => s.id === id);

/** Whether the note a change left behind still has what the change gave it: the same note at the same path, and `pick` of it the same. */
export function still(left: NoteMeta, pick: (note: NoteMeta) => unknown): boolean {
  const now = noteAt(useWorkspace.getState().notes, left.path);
  return now !== undefined && now.id === left.id && JSON.stringify(pick(now)) === JSON.stringify(pick(left));
}

/** Whether the note a step made is as it was made: nothing was written in it since, so putting it in the trash loses no words. */
export async function untouched(made: { meta: NoteMeta; hash: string }, client = useWorkspace.getState().client): Promise<boolean> {
  // Words that could not be saved are not in the file, and would go with it.
  if ((await flushOpenPage()).some((file) => file.path === made.meta.path)) return false;
  const now = await client?.read(made.meta.path).catch(() => null);
  return now?.hash === made.hash;
}

/** Undo for values set on a page (its status, its dates): puts back what they were, while the page still has what was set,
 * and sets them again. `write` is the op that set them. */
export function undoValues(saved: NoteMeta, before: Record<string, unknown>, write: (values: Record<string, unknown>) => Promise<unknown>): UndoAction & { label: string } {
  const keys = Object.keys(before);
  const values = (n: NoteMeta) => keys.map((key) => n.props[key] ?? null);
  const after = Object.fromEntries(keys.map((key) => [key, saved.props[key] ?? null]));
  return {
    label: "Undo",
    run: () => write(before),
    fits: () => still(saved, values),
    again: () => write(after),
    fitsAgain: () => still({ ...saved, props: { ...saved.props, ...before } }, values),
  };
}

/** Undo for a change that is one commit: all of it goes back as a new commit, or, when a file changed since, none of it.
 * Undefined without a commit (history is off, or the browser preview). `then` runs once it is back, for what it has to
 * read again; without it the window's lists are read. `said` is what the person is told once it is back. */
export function undoCommitted(commit: string | null | undefined, { said, then }: { said?: string; then?: () => unknown } = {}): { label: string; run: () => Promise<boolean> } | undefined {
  if (!commit) return undefined;
  return {
    label: "Undo",
    run: async () => {
      const { client, toast } = useWorkspace.getState();
      if (!client) return false;
      // Typing waiting to be written is a change like any other, so it is seen as one.
      await flushOpenPage();
      try {
        await takeBack(client, commit);
      } catch (err) {
        if (!(err instanceof NotUndone)) throw err;
        toast(err.message, "failed");
        return false;
      }
      try {
        await (then ?? (await import("./reload")).reloadLists)();
      } catch {
        // It is undone; what shows it is read again at the next change on disk.
      }
      if (said) toast(said);
      return true;
    },
  };
}
