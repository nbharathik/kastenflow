// The Import view's steps against the vault client: the plan, the import,
// and taking it back, each reloading what the window lists afterwards.

import { create } from "zustand";

import { formatCount } from "../../lib/format-count";
import type { ImportOptions, ImportProgress, ImportSummary, Imported } from "../../lib/vault/types";
import { reloadLists as reload } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits, NotUndone, takeBack } from "../workspace/take-back";
import type { Say } from "../workspace/undo";

/** The import commit that was last taken back, so the view that shows it can stand down however it was undone (its button, or the notice's). */
export const useUndoneImport = create<{ commit: string | null }>()(() => ({ commit: null }));

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function client() {
  const found = useWorkspace.getState().client;
  if (!found) throw new Error("No vault is open");
  return found;
}

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

async function attempt<T>(run: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

export const planImport = (source: string, options: ImportOptions): Promise<Outcome<ImportSummary>> => attempt(() => client().planImport(source, options));

/** Stops the look or import under way; it then fails, with nothing written. */
export async function cancelImport(): Promise<void> {
  await attempt(() => client().cancelImport());
}

/** Hears how far a look or an import is, until the returned function is called. */
export const hearProgress = (heard: (progress: ImportProgress) => void): (() => void) => useWorkspace.getState().client?.onImportProgress(heard) ?? (() => {});

export async function runImport(source: string, options: ImportOptions): Promise<Outcome<Imported>> {
  const done = await attempt(() => client().importNotes(source, options));
  if (done.ok) {
    await reload();
    useUndoneImport.setState({ commit: null });
    const { project } = done.value.summary;
    const commit = done.value.commit;
    // One notice for the whole import, with the Undo that takes all of it back.
    useWorkspace.getState().toast(
      `Imported ${counts(done.value.summary)} into “${project}”`,
      commit
        ? {
            label: "Undo",
            run: async (say) => {
              await takeOut(commit, say);
              return true;
            },
          }
        : undefined,
    );
  }
  return done;
}

/** Takes the import back; its error says what stopped it. */
export async function undoImport(commit: string): Promise<Outcome<null>> {
  try {
    await takeOut(commit, useWorkspace.getState().toast);
    return { ok: true, value: null };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

async function takeOut(commit: string, say: Say): Promise<void> {
  try {
    await takeBack(client(), commit);
  } catch (err) {
    if (!(err instanceof NotUndone)) throw err;
    throw new NoLongerFits(`${err.path} changed since the import (${err.how}), so nothing was undone. Undo that change first, or trash what you no longer want.`);
  }
  await reload();
  useUndoneImport.setState({ commit });
  say("The import is undone");
}

/** What an import holds, most telling first, with nothing said twice: a picture is not also a file. */
export function tallies(s: ImportSummary): { count: number; words: string }[] {
  const pictures = s.pictures ?? 0;
  const parts: [number, string][] = [
    [s.notes, "page"],
    [s.days + s.daysAppended, "journal day"],
    [s.todos ?? 0, "to-do"],
    [pictures, "picture"],
    [s.files - pictures, pictures > 0 ? "other file" : "file"],
    [s.boards, "whiteboard"],
    [s.tags, "tag"],
  ];
  return parts.filter(([count]) => count > 0).map(([count, word]) => ({ count, words: count === 1 ? word : `${word}s` }));
}

/** What an import would write; 0 when all of it is here already. */
export const total = (s: ImportSummary): number => s.notes + s.days + s.daysAppended + s.boards + s.files + s.tags;

/** "8 pages, 2 journal days and 1 whiteboard": what a button and a notice name. */
export function counts(s: ImportSummary): string {
  const parts = tallies({ ...s, todos: 0, pictures: 0 }).map(({ count, words }) => `${formatCount(count)} ${words}`);
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
