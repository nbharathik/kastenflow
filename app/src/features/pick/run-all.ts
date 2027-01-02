// One change to many pages, however many: a batch holds a hundred changes and
// is one commit, so more go as several commits, one after the other, and still
// give one notice with one Undo.
//
// The plan is made once, from the pages as they are; the core checks each batch
// again. When it refuses one, those before it stay made and are said, and the
// Undo takes those back. Undo goes through the commits from the newest: one
// that cannot go back, as a page in it changed since, is named and does not
// stop the others. Without history (and in the browser preview) there are no
// commits, and each page is changed, and put back, by itself.

import { BATCH_LIMITS, type BatchAnswer, type BatchChange, type BatchRun } from "../../lib/vault/batch-types";
import { counted } from "../library/bulk";
import { plainRefusal } from "../tags/views/table/bulk-run";
import { useTags } from "../tags/store";
import { titleOf } from "../workspace/names";
import { flushOpenPage, flushPath, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits, NotUndone, takeBack } from "../workspace/take-back";
import { noteAt } from "../workspace/tree";
import type { UndoAction } from "../workspace/undo";
import { followMoved } from "./follow-moved";
import { makeOne, type Made } from "./one-by-one";

/** What was made together and goes back together: one commit, or one page. */
interface Part {
  size: number;
  paths: string[];
  back?: () => Promise<unknown>;
}

export interface Ran {
  /** How many changes were asked for. */
  total: number;
  /** The pages changed, as they were called before. */
  made: string[];
  parts: Part[];
  /** Why the rest was not made, in the vault's words. */
  why: string | null;
  /** The titles as they were, by path. */
  titles: ReadonlyMap<string, string>;
  /** How many of them were on the whiteboard already, for a change that puts pages on one. */
  already: number;
  /** Whether pages have other paths now. */
  moves: boolean;
}

export interface RunOptions {
  /** The commit's summary. */
  reason: string;
  /** Called as changes are made. */
  progress?(done: number, total: number): void;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const sizeOf = (change: BatchChange) => new TextEncoder().encode(JSON.stringify(change)).length;
/** Room left for what is sent around the changes. */
const BYTES = BATCH_LIMITS.bytes * 0.9;

/** The changes in the parts that each make one batch. */
export function batchesOf(changes: readonly BatchChange[]): BatchChange[][] {
  const batches: BatchChange[][] = [];
  let bytes = 0;
  for (const change of changes) {
    const size = sizeOf(change);
    const last = batches.at(-1);
    if (!last || last.length >= BATCH_LIMITS.changes || bytes + size > BYTES) {
      batches.push([change]);
      bytes = size;
    } else {
      last.push(change);
      bytes += size;
    }
  }
  return batches;
}

/** The pages a change is about. */
const pagesOf = (change: BatchChange): string[] => (change.kind === "add_to_board" ? (change.notes as string[]) : [change.path as string]);
const isMove = (change: BatchChange) => change.kind === "move" || change.kind === "set_parent";

/** How many pages a whiteboard had already, by what it answers when it is given some. */
const alreadyOn = (answer: BatchAnswer | Made["added"]): number =>
  Array.isArray(answer?.nodes) && Array.isArray(answer.created) ? answer.nodes.length - answer.created.length : 0;

/** Whether the vault cannot make commits at all: then it goes page by page. */
const noCommits = (why: string) => why.includes("needs the vault's history") || why.includes("needs the desktop app");

/** The lists catch up, open pages show what is on disk, and tabs follow what moved. */
async function catchUp(paths: readonly string[], moves: boolean, known?: ReadonlyMap<string, string>): Promise<void> {
  if (moves) await followMoved(known);
  else await useWorkspace.getState().refresh();
  await useTags.getState().load();
  for (const path of paths) reloadOpenPage(path);
}

/** Makes the changes, a commit for each hundred. Throws only when nothing could be started. */
export async function runAll(changes: BatchChange[], { reason, progress }: RunOptions): Promise<Ran> {
  const { client, notes } = useWorkspace.getState();
  const ran: Ran = { total: changes.length, made: [], parts: [], why: null, titles: new Map(notes.map((n) => [n.path, titleOf(n)])), already: 0, moves: changes.some(isMove) };
  if (!client || changes.length === 0) return ran;
  const known = new Map<string, string>();
  let done = 0;
  let single = false;
  try {
    // Typing waiting in an open page is written first, so the change builds on it.
    await flushPath(...changes.flatMap(pagesOf));
    const batches = batchesOf(changes);
    for (const [i, batch] of batches.entries()) {
      let run: BatchRun;
      try {
        run = await client.runBatch(batch, batches.length > 1 ? `${reason} (part ${i + 1} of ${batches.length})` : reason);
      } catch (err) {
        if (i > 0 || !noCommits(message(err))) throw err;
        single = true;
        break;
      }
      const paths = batch.flatMap(pagesOf);
      const { commit } = run;
      batch.forEach((change, at) => {
        const to = run.results[at]?.path;
        if (isMove(change) && to && to !== change.path) known.set(change.path as string, to);
        ran.already += alreadyOn(run.results[at]);
      });
      ran.made.push(...paths);
      ran.parts.push({ size: batch.length, paths, back: commit ? () => takeBack(client, commit) : undefined });
      done += batch.length;
      progress?.(done, changes.length);
    }
  } catch (err) {
    ran.why = plainRefusal(message(err));
  }
  if (single) await eachAlone(ran, changes, progress);
  if (ran.parts.length > 0) await catchUp(ran.made, ran.moves && !single, known).catch(() => {}); // The changes are made; what shows them is read again at the next change on disk.
  return ran;
}

/** Page by page: one that fails is left out, and the others go on. */
async function eachAlone(ran: Ran, changes: readonly BatchChange[], progress: RunOptions["progress"]): Promise<void> {
  const client = useWorkspace.getState().client!;
  for (const [i, change] of changes.entries()) {
    try {
      const { back, added } = await makeOne(client, change);
      ran.already += alreadyOn(added);
      const paths = pagesOf(change);
      ran.made.push(...paths);
      ran.parts.push({ size: 1, paths, back });
    } catch (err) {
      ran.why ??= plainRefusal(message(err));
    }
    progress?.(i + 1, changes.length);
  }
}

/** The one Undo for all that was made, and for what `also` takes back after it. Undefined when there is nothing to take back. */
export function undoAll(ran: Ran, undone: string, also?: () => Promise<void>): UndoAction["run"] | undefined {
  const parts = ran.parts.filter((part) => part.back);
  if (parts.length === 0) return undefined;
  const total = parts.reduce((sum, part) => sum + part.size, 0);
  // Those still to do, the newest first: a second try goes on with the ones that failed.
  let left = parts.reverse();
  const stays: string[] = [];
  let lost = 0;
  return async (say) => {
    const failed: Part[] = [];
    let why = "";
    // Typing waiting to be written is a change like any other, so it is seen as one.
    await flushOpenPage();
    for (const part of left) {
      try {
        await part.back!();
      } catch (err) {
        if (!(err instanceof NoLongerFits)) {
          failed.push(part);
          why ||= message(err);
          continue;
        }
        lost += part.size;
        const path = err instanceof NotUndone ? err.path : part.paths[0]!;
        const note = noteAt(useWorkspace.getState().notes, path);
        const name = `“${note ? titleOf(note) : (ran.titles.get(path) ?? path)}”`;
        stays.push(`${name} was changed since${part.size > 1 ? `, so the ${counted(part.paths, "page")} changed together with it stay as they are` : ""}`);
      }
    }
    left = failed;
    await catchUp(ran.made, ran.moves).catch(() => {}); // It is undone; what shows it is read again at the next change on disk.
    const open = failed.reduce((sum, part) => sum + part.size, 0);
    if (open === 0) await also?.();
    const back = total - lost - open;
    const others = stays.length > 2 ? `${stays.slice(0, 2).join(". ")}. ${stays.length - 2} more could not go back either` : stays.join(". ");
    if (open > 0) throw new Error([`Took back ${back} of ${total} changes`, others, why].filter(Boolean).join(". "));
    if (back === 0) throw new NoLongerFits(`Not undone: ${others}`);
    say(others ? `Took back ${back} of ${total} changes. ${others}` : undone);
    return true;
  };
}

export interface Told {
  /** What a person calls one of them: "page", "card", "row". */
  noun: string;
  /** The notice, around "3 pages", "“Budget”" or "100 of 250 pages". */
  did(what: string): string;
  /** What is said once it is taken back. */
  undone: string;
  /** What is taken back after it, as the room made for the pages. */
  also?(): Promise<void>;
  /** What else there is to say of the ones that needed no change: " (2 already were)". */
  more?: string;
}

/** Says what was made, with one Undo for all of it. True when everything was. */
export function tellAll(ran: Ran, { noun, did, undone, also, more = "" }: Told): boolean {
  const { toast } = useWorkspace.getState();
  const [done, whole] = [ran.made.length, ran.why === null];
  if (done === 0) {
    if (ran.why) toast(ran.why, "failed");
    return false;
  }
  const run = undoAll(ran, undone, also);
  const action = run && ({ label: "Undo", run } as const);
  if (whole) {
    toast(`${did(done === 1 ? `“${ran.titles.get(ran.made[0]!) ?? ran.made[0]}”` : counted(ran.made, noun))}${more}`, action);
    return true;
  }
  const rest = ran.total - ran.parts.reduce((sum, part) => sum + part.size, 0);
  const reason = ran.why!.replace(/^Nothing was changed: /, "").replace(", so nothing was changed. Try again", ". Try again with those");
  toast(`${did(`${done} of ${ran.total.toLocaleString()} ${noun}s`)}. The other ${rest.toLocaleString()} ${rest === 1 ? "was" : "were"} not changed: ${reason}`, { failed: true, action });
  return false;
}
