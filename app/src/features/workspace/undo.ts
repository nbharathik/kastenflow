// Undo from anywhere: the last things done in this window that can be taken
// back, the newest first, for Ctrl+Z where nothing being edited has an undo
// of its own (text, a whiteboard, a deck), and for the palette's "Undo: …".
//
// A notice with an Undo is a step here by itself (store.ts): `toast` takes the
// action, and its button and the key run the same step, once. A step looks
// first whether what it changed is still as it left it, and leaves it alone
// and says so when it is not. One that fails for another reason (a file held
// open by another program) stays, to be tried again.
//
// What a step says while it runs goes through the `say` it is given, not to the
// window: that is how its words, its reason for failing and its own way back
// are told from those of anything else done meanwhile. Undoing something can
// often be done again: an undo that says an Undo of its own (renaming back is a
// rename) is that way, and `again` names one for the rest.
//
// The list is this window's memory of this vault, not history: the vault
// keeps every version whatever happens here.

import { create } from "zustand";

import { usePeek } from "../peek/store";
import type { NoteMeta } from "../../lib/vault/types";
import { noticeOf, type Answered, type NoticeAction, type NoticeHow, type UndoNotice } from "./notices";
import { flushOpenPage, pageHistory } from "./page/open-page";
import type { PageHistory, PageMark } from "../pages/editor/page-history";
import { useWorkspace } from "./store";
import { NoLongerFits, takeBack } from "./take-back";
import { noteAt } from "./tree";

/** Says something: the window's `toast`, or, in a step that runs, what hears it for the step. */
export type Say = <const H extends NoticeHow>(text: string, how?: Answered<H>) => void;

/** What a step gives back: anything but false and null means that it worked. Nothing at all is no answer. */
export type Worked = boolean | string | number | (object & { then?: undefined }) | null;

/** How to take one thing back. */
export interface UndoAction {
  /** Takes it back. False, null or an error when that did not work. Whatever it says, it says with `say`. */
  run: (say: Say) => Worked | Promise<Worked>;
  /** Whether it still can be: nothing changed since what `run` would change. */
  fits?: () => boolean | Promise<boolean>;
  /** Does it again, where doing it a second time is safe. */
  again?: (say: Say) => Worked | Promise<Worked>;
  /** Whether it can be done again: things are as they were before it. */
  fitsAgain?: () => boolean | Promise<boolean>;
  /** The id of the page whose title, properties or picture this changed: Ctrl+Z in that page's text takes it back too. */
  page?: string | null;
}

export interface Step extends UndoAction {
  id: number;
  /** What was done, in the notice's words. */
  text: string;
  /** How often it failed. */
  failures: number;
  /** What was written by then in each page open, to know later which is newer. */
  written: WeakMap<PageHistory, PageMark>;
}

/** Steps kept in each direction. */
export const STEPS = 20;
/** After this many failures Ctrl+Z goes on to the step before; its notice can still try it. */
const TRIES = 2;

interface UndoState {
  /** Done, the latest last. */
  done: Step[];
  /** Taken back, the latest last. */
  undone: Step[];
}

export const useUndo = create<UndoState>()(() => ({ done: [], undone: [] }));

type Way = "done" | "undone";

let nextId = 1;
/** How many things were done, and how many vaults were open: a step that runs sees that it is not alone. */
let count = 0;
let vaults = 0;
/** The step that runs, and those asked for since: one at a time, in that order. */
let line: Promise<unknown> | null = null;

const push = (way: Way, step: Step) => useUndo.setState((s) => ({ [way]: [...s[way], step].slice(-STEPS) }));
const drop = (way: Way, id: number) => useUndo.setState((s) => ({ [way]: s[way].filter((step) => step.id !== id) }));

/** The pages in front, the nearest first, that have an undo of their own. */
function pagesInFront(): PageHistory[] {
  const paths = [usePeek.getState().peek?.path, useWorkspace.getState().place.path];
  return paths.flatMap((path) => (path && pageHistory(path)) || []);
}

function stepOf(text: string, { run, fits, again, fitsAgain, page }: UndoAction): Step {
  const written = new WeakMap(pagesInFront().map((page) => [page, page.mark()] as const));
  return { id: nextId++, text, run, fits, again, fitsAgain, page, failures: 0, written };
}

/** Remembers something just done, and forgets what could have been done again: it would no longer follow. */
export function remember(text: string, action: UndoAction): Step {
  const step = stepOf(text, action);
  count++;
  push("done", step);
  useUndo.setState({ undone: [] });
  return step;
}

/** Forgets every step: they belong to the vault that was open. */
export function forgetSteps(): void {
  vaults++;
  useUndo.setState({ done: [], undone: [] });
}

const isUndo = (action: NoticeAction | undefined): action is UndoNotice => action?.label === "Undo" && action.step === undefined;

/** The button for a notice whose action is "Undo": it is a step, which the button and the key take back. */
export function offered(text: string, action: NoticeAction): { step: number; action: { label: string; run: () => Promise<void> } } | undefined {
  if (!isUndo(action)) return undefined;
  const { id } = remember(text, action);
  return { step: id, action: { label: "Undo", run: () => undoStep(id) } };
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The step Ctrl+Z takes: the latest, past those that failed again and again. */
const latest = (steps: readonly Step[]): Step | undefined => steps.findLast((s) => s.failures < TRIES) ?? steps.at(-1);

/** What "Undo: …" and "Redo: …" would take. */
export const nextSteps = (): { undo: Step | undefined; redo: Step | undefined } => {
  const { done, undone } = useUndo.getState();
  return { undo: latest(done), redo: latest(undone) };
};

/** What a step said while it ran. */
interface Said {
  text: string;
  how?: NoticeHow;
}
const failed = ({ text, how }: Said) => noticeOf(0, text, how, 0).failed === true;
const actionOf = ({ how }: Said): NoticeAction | undefined => (typeof how !== "object" ? undefined : "label" in how ? how : how.action);

/** What a step becomes once it ran: the same thing, the other way. */
function opposite(way: Way, step: Step, said: readonly Said[]): Step | null {
  const own = said.map(actionOf).find(isUndo);
  // What was done a second time says best how to undo that: a page has another place in the trash now.
  if (own && (way === "undone" || !step.again)) return stepOf(step.text, { ...own, page: step.page });
  // Without a check of its own the way back is only offered while nothing else was done, which the list sees to.
  return step.again ? stepOf(step.text, { run: step.again, fits: step.fitsAgain, again: step.run, fitsAgain: step.fits, page: step.page }) : null;
}

async function take(way: Way, id: number | null): Promise<void> {
  const from = useUndo.getState()[way];
  const step = id === null ? latest(from) : from.find((s) => s.id === id);
  const { toast, dismiss, toasts } = useWorkspace.getState();
  const undoing = way === "done";
  if (!step) return toast(id === null ? `Nothing to ${undoing ? "undo" : "do again"}` : "That can no longer be undone here. Its earlier version is in the history.");
  // Its notice goes with it, whichever way it was asked for.
  for (const t of toasts) if (t.step === step.id) dismiss(t.id);

  const [before, vault] = [count, vaults];
  const said: Said[] = [];
  let worked = false;
  let error: unknown;
  try {
    const fits = step.fits?.() ?? true;
    if (!(typeof fits === "boolean" ? fits : await fits)) throw new NoLongerFits(`Not ${undoing ? "undone" : "done again"}, because it changed since: ${step.text}`);
    const result = await step.run((text, how) => void said.push({ text, how }));
    worked = result !== undefined && result !== null && result !== false;
  } catch (err) {
    error = err;
  }
  // The steps of a vault that is no longer open are not this one's.
  if (vaults !== vault) return;
  if (!worked && !(error instanceof NoLongerFits)) {
    const last = said.findLast(failed);
    return keep(way, step, error === undefined ? last?.text : message(error), typeof last?.how === "object" && "details" in last.how ? last.how.details : undefined);
  }

  drop(way, step.id);
  const back = worked ? opposite(way, step, said) : null;
  if (!undoing && back) push("done", back);
  // What was done meanwhile comes after it, so it cannot be done again on top of that.
  if (undoing && back && count === before) push("undone", back);
  // What was undone earlier rests on this one: with no way back to it, that is gone too.
  else if (undoing) useUndo.setState({ undone: [] });
  if (!worked) return toast(message(error), "failed");
  for (const { text, how } of said.filter(failed)) toast(text, how);
  const own = said.findLast((one) => !failed(one));
  const offer = back && useUndo.getState()[undoing ? "undone" : "done"].includes(back);
  const action = own && actionOf(own);
  toast(
    own?.text ?? `${undoing ? "Undone" : "Done again"}: ${step.text}`,
    offer ? { label: undoing ? "Redo" : "Undo", step: back.id, run: () => (undoing ? redoStep(back.id) : undoStep(back.id)) } : isUndo(action) ? undefined : action,
  );
}

/** A step that did not work, though it still fits: it stays where it was, and the notice can try it again. */
function keep(way: Way, step: Step, why: string | undefined, details: string | undefined): void {
  useUndo.setState((s) => ({ [way]: s[way].map((one) => (one.id === step.id ? { ...one, failures: one.failures + 1 } : one)) }));
  const undoing = way === "done";
  const what = `Not ${undoing ? "undone" : "done again"}: ${step.text.replace(/\.$/, "")}`;
  useWorkspace.getState().toast(why ? `${what}. ${why}` : what, {
    failed: true,
    details,
    action: { label: "Try again", step: step.id, run: () => (undoing ? undoStep(step.id) : redoStep(step.id)) },
  });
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

/** Ctrl+Z (and Ctrl+Shift+Z) with the focus outside the text: what was written in the page in front goes first when it is
 * newer than the last step, so that things go back in the order they were done. */
function newest(way: Way): Promise<void> {
  const step = latest(useUndo.getState()[way]);
  const own = way === "done" ? "undo" : "redo";
  const written = !line && pagesInFront().some((page) => page.newer(own, step?.written.get(page)) && page.go(own));
  return written ? Promise.resolve() : queued(way, null);
}
export const undoNewest = (): Promise<void> => newest("done");
export const redoNewest = (): Promise<void> => newest("undone");

/** Whether the last step changed the page in front beside its text, so that Ctrl+Z in the text is about it as well. */
export function stepOnPage(way: "undo" | "redo"): boolean {
  const page = nextSteps()[way]?.page;
  const { place, notes } = useWorkspace.getState();
  return Boolean(page) && [usePeek.getState().peek?.path, place.path].some((path) => path && noteAt(notes, path)?.id === page);
}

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
export function undoValues(saved: NoteMeta, before: Record<string, unknown>, write: (values: Record<string, unknown>, say: Say) => Promise<Worked>): UndoNotice {
  const keys = Object.keys(before);
  const values = (n: NoteMeta) => keys.map((key) => n.props[key] ?? null);
  const after = Object.fromEntries(keys.map((key) => [key, saved.props[key] ?? null]));
  return {
    label: "Undo",
    run: (say) => write(before, say),
    fits: () => still(saved, values),
    again: (say) => write(after, say),
    fitsAgain: () => still({ ...saved, props: { ...saved.props, ...before } }, values),
  };
}

/** Undo for a change that is one commit: all of it goes back as a new commit, or, when a file changed since, none of it.
 * Undefined without a commit (history is off, or the browser preview). `then` runs once it is back, for what it has to
 * read again; without it the window's lists are read. `said` is what the person is told once it is back. */
export function undoCommitted(commit: string | null | undefined, { said, then }: { said?: string; then?: () => unknown } = {}): UndoNotice | undefined {
  if (!commit) return undefined;
  return {
    label: "Undo",
    run: async (say) => {
      const { client } = useWorkspace.getState();
      if (!client) return false;
      // Typing waiting to be written is a change like any other, so it is seen as one.
      await flushOpenPage();
      await takeBack(client, commit);
      try {
        await (then ?? (await import("./reload")).reloadLists)();
      } catch {
        // It is undone; what shows it is read again at the next change on disk.
      }
      if (said) say(said);
      return true;
    },
  };
}

/** Whether what went to the trash as `trashed` is still there; true too when the trash cannot be read, as restoring says why then. */
export async function inTrash(trashed: string): Promise<boolean> {
  const list = await useWorkspace.getState().client?.listTrash().catch(() => null);
  return !list || list.some((item) => item.trashed === trashed);
}
