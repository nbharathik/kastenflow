// The look, the import or its undo under way, kept outside the view: it goes on while
// another view is open, the status bar shows it there with its Cancel, and
// the Import view picks it up where it is.

import { create } from "zustand";

import type { ImportProgress, ImportSummary, Imported } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import type { Say } from "../workspace/undo";
import { KINDS } from "./kinds";
import { cancelImport, hearProgress, planImport, runImport, takeOut, useUndoneImport, type Outcome } from "./run";

export type Busy = "looking" | "importing" | "undoing";

/** How far it is. What is dropped on the window is copied first, counted in bytes. */
export type Progress = Omit<ImportProgress, "stage"> & { stage: ImportProgress["stage"] | "copying" };

interface ImportJob {
  /** The app the steps are shown for. */
  from: string;
  source: string;
  project: string;
  busy: Busy | null;
  at: Progress | null;
  /** Cancel was pressed, and it has not stopped yet. */
  stopping: boolean;
  /** The last one was stopped. */
  stopped: boolean;
  plan: ImportSummary | null;
  done: Imported | null;
  error: string | null;
}

const START: ImportJob = { from: KINDS[0]!.id, source: "", project: "", busy: null, at: null, stopping: false, stopped: false, plan: null, done: null, error: null };

export const useImportJob = create<ImportJob>()(() => START);

const get = useImportJob.getState;
const set = useImportJob.setState;

/** Which piece of work the answers are for: one of a vault that was closed since is let go. */
let turn = 0;

const away = () => useWorkspace.getState().place.view !== "import";
export const openImport = (): void => useWorkspace.getState().go({ view: "import" });

/** Runs one piece of work, with its progress heard. Null when it did not work, which is then said, or when it is of no use any more. */
async function work<T>(busy: Busy, run: () => Promise<Outcome<T>>): Promise<{ value: T } | null> {
  const mine = ++turn;
  set({ busy, at: null, stopping: false, stopped: false, error: null });
  const stop = hearProgress((at) => mine === turn && set({ at }));
  const result = await run();
  stop();
  if (mine !== turn) return null;
  const { stopping } = get();
  set({ busy: null, at: null, stopping: false });
  if (result.ok) return { value: result.value };
  if (stopping) set({ stopped: true });
  else {
    set({ error: result.error });
    if (away() && busy !== "undoing") useWorkspace.getState().toast(result.error, { failed: true, action: { label: "Open Import", run: openImport } });
  }
  return null;
}

const options = () => ({ project: get().project.trim() || undefined });

/** Reads what is at `source`, and shows what would come in. What was dropped on the window is not there yet: `bring` copies
 * it and says where it is, hearing after each step whether to go on. */
export async function look(bring?: (step: (done: number, total: number) => boolean) => Promise<string>): Promise<void> {
  if (!get().source.trim() || get().busy) return;
  set({ plan: null });
  const found = await work("looking", async () => {
    if (bring) {
      const mine = turn;
      const step = (done: number, total: number) => {
        if (mine !== turn || get().stopping) return false;
        set({ at: { stage: "copying", done, total } });
        return true;
      };
      try {
        set({ source: await bring(step), at: null });
      } catch (err) {
        // Its name alone leads nowhere.
        if (mine === turn) set({ source: "" });
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
    return planImport(get().source, options());
  });
  if (!found) return;
  const { kind, project } = found.value;
  // The steps shown are those of what it turned out to be.
  const shown = KINDS.find((k) => k.id === get().from)!;
  set({ plan: found.value, from: shown.kind === kind ? shown.id : KINDS.findLast((k) => k.kind === kind)!.id });
  if (away()) useWorkspace.getState().toast(`“${project}” is ready to import`, { label: "See what comes in", run: openImport });
}

/** What is picked with Browse, or dropped on the window, is looked at at once. */
export async function lookAt(source: string, bring?: Parameters<typeof look>[0]): Promise<void> {
  if (get().busy) return;
  set({ done: null, source });
  await look(bring);
}

export async function start(): Promise<void> {
  const { source, plan, busy } = get();
  if (!plan || busy) return;
  const imported = await work("importing", () => runImport(source, options(), undoImport));
  if (imported) set({ done: imported.value, plan: null });
}

export function cancel(): void {
  set({ stopping: true });
  void cancelImport();
}

/** Takes the import `commit` back, shown as the import was. Its error says why it was not; what the view shows is its own. */
export async function undoImport(commit: string, say: Say): Promise<true> {
  if (get().busy) throw new Error("Another import is under way. Undo this one when that is done");
  let why: unknown = null;
  await work("undoing", async () => {
    try {
      await takeOut(commit, say);
      return { ok: true, value: null };
    } catch (err) {
      why = err;
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  if (!why) return true;
  // Where the view shows something else, only the notice says it.
  if (get().done?.commit !== commit) set({ error: null, stopped: false });
  throw why;
}

export async function undo(): Promise<void> {
  const commit = get().done?.commit;
  if (!commit || get().busy) return;
  // Why it did not work stands in the view, which has the button.
  await undoImport(commit, useWorkspace.getState().toast).catch(() => {});
}

/** What was looked at is what gets imported: another folder or name puts the plan away. */
export const edit = (change: { source: string } | { project: string }): void => set({ ...change, plan: null, stopped: false });
export const again = (): void => set({ done: null, source: "", project: "", error: null });

// Taken back, by its button or the notice's Undo: the result has nothing left to say.
useUndoneImport.subscribe(({ commit }) => {
  if (commit && get().done?.commit === commit) set({ done: null });
});

// Another vault: what was under way belongs to the one before.
useWorkspace.subscribe(({ client }, before) => {
  if (client === before.client) return;
  if (get().busy) void before.client?.cancelImport().catch(() => {}); // it ends by itself then
  turn++;
  set(START);
});

const STAGES: Record<Progress["stage"], string> = {
  copying: "Copying what you dropped",
  unpacking: "Unpacking the zip file",
  reading: "Reading the notes",
  preparing: "Getting everything ready",
  writing: "Writing to your vault",
  saving: "Saving it as one change",
};

/** One that is done sooner shows nothing. */
export const QUIET_MS = 400;

export const LABELS: Record<Busy, string> = {
  looking: "Looking at your notes",
  importing: "Importing your notes",
  undoing: "Undoing the import",
};

/** Taking an import back goes the same way, the other way round. */
const BACK: Partial<typeof STAGES> = {
  reading: "Reading what came in",
  preparing: "Checking what changed since",
  writing: "Taking it out of your vault",
};

/** What it is doing now. */
export function doing({ busy, at, stopping }: Pick<ImportJob, "busy" | "at" | "stopping">): string {
  if (stopping) return "Stopping";
  if (at) return (busy === "undoing" && BACK[at.stage]) || STAGES[at.stage];
  return busy ? LABELS[busy] : "";
}

/** What is being saved is written already: from there on, only Undo takes an import back. */
export const canStop = ({ stopping, at }: Pick<ImportJob, "stopping" | "at">): boolean => !stopping && at?.stage !== "saving";
