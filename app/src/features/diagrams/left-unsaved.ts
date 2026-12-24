// A diagram's change that the vault did not take (a full disk, a locked file):
// kept on this computer until it is written, put back when the diagram is
// opened again, and meanwhile tried again by itself, so leaving a diagram or
// closing the app never loses what was drawn. A file that changed since is not
// written over: the change brings back the version it was drawn on, so it goes
// to a copy beside it, and to a diagram of its own when the file is gone.

import type { VaultClient } from "../../lib/vault/types";
import { registerWriter } from "../workspace/page/open-page";
import { keepUnsaved, unsavedFor, writeUnsavedNow } from "../workspace/page/unsaved";
import { useWorkspace } from "../workspace/store";
import { titleOfPath } from "./names";
import { prettyXml } from "./pretty-xml";
import { diagramChanged } from "./store";

export type DiagramStore = Pick<VaultClient, "saveDiagram" | "saveDiagramPreview" | "diagram" | "createDiagram">;

/** A source as the editor sent it, and the hash of the version it was drawn on. */
export interface Change {
  xml: string;
  hash: string;
}

/** Where a change was written: over its own file, to a copy beside a file that changed since, or to a new diagram when the file is
 * gone. The hash of a file just made is not known until it is read, and is empty. */
export interface Landed {
  how: "saved" | "copy" | "new";
  path: string;
  hash: string;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** How long after a save that failed the next try comes: 5 s, then twice as long each time, at most a minute. */
export const retryAfter = (failures: number) => Math.min(60_000, 5_000 * 2 ** failures);

/** Writes a change where it can go without costing anyone theirs. */
export async function land(client: DiagramStore, path: string, xml: string, svg: string | null, hash: string): Promise<Landed> {
  try {
    const done = await client.saveDiagram(path, xml, svg, hash);
    return done.status === "conflict" ? { how: "copy", path: done.copy, hash: "" } : { how: "saved", path, hash: done.diagram.hash };
  } catch (err) {
    // Only a file that is not there: another reason may pass, and the change waits for that.
    if (!message(err).startsWith("No note at ")) throw err;
    const title = `${titleOfPath(path)} (recovered)`;
    const project = path.startsWith("projects/") ? (path.split("/")[1] ?? null) : null;
    // Its project may have gone with it.
    const made = await client.createDiagram(title, project, xml).catch((why: unknown) => (project ? client.createDiagram(title, null, xml) : Promise.reject(why)));
    return { how: "new", path: made, hash: "" };
  }
}

/** Keeps a change on this computer at once, or with null forgets it: it was written. */
export function keepChange(path: string, change: Change | null): void {
  keepUnsaved(path, change && { body: change.xml, base: change.hash, id: null, at: Date.now() });
  writeUnsavedNow();
}

interface Left extends Change {
  client: DiagramStore;
  failures: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** The try under way. A second beside it would bring back the same version, and so end in a copy. */
  trying: Promise<void> | null;
  /** The person asked for the try under way, or the next one. */
  asked: boolean;
  /** It is not waited for any more by what saves everything open. */
  forget(): void;
}

/** Changes of diagrams that are not open any more, tried again until they are written. */
const left = new Map<string, Left>();

function letGo(path: string): Left | undefined {
  const mine = left.get(path);
  if (mine?.timer) clearTimeout(mine.timer);
  left.delete(path);
  mine?.forget();
  return mine;
}

/** The change kept for the diagram at `path`, for its editor, which saves it from now on. Null when there is none. */
export function takeChange(path: string): Change | null {
  const mine = letGo(path);
  if (mine) return { xml: mine.xml, hash: mine.hash };
  const kept = unsavedFor(path);
  return kept && { xml: kept.body, hash: kept.base };
}

/** Says that a change went somewhere else than its diagram, and offers to open that. */
export function tellLanded(path: string, landed: Landed): void {
  const { toast, openPath } = useWorkspace.getState();
  const why = landed.how === "copy" ? "changed elsewhere, so your last change is in a copy" : `was moved or deleted, so your last change is in “${titleOfPath(landed.path)}”`;
  toast(`“${titleOfPath(path)}” ${why}`, { label: landed.how === "copy" ? "Open the copy" : "Open it", run: () => openPath(landed.path) });
}

/** The diagram was left with a change the vault did not take: says so, and goes on trying. It still counts as something open that has
 * edits waiting, so that quitting, an update or a rename saves it first, or knows that it could not. */
export function leaveUnsaved(client: DiagramStore, path: string, change: Change, why: string): void {
  letGo(path);
  keepChange(path, change);
  const mine: Left = { ...change, client, failures: 0, timer: null, trying: null, asked: false, forget: () => {} };
  left.set(path, mine);
  mine.forget = registerWriter({ file: () => ({ path, title: titleOfPath(path) }), flush: () => tryNow(path, false), unsaved: () => left.get(path) === mine });
  tellNotSaved(path, why);
  tryLater(path);
}

function tellNotSaved(path: string, why: string): void {
  useWorkspace.getState().toast(`“${titleOfPath(path)}” could not be saved${why ? `: ${why}` : ""}`, { label: "Try again", run: () => void tryNow(path, true) });
}

function tryLater(path: string): void {
  const mine = left.get(path);
  if (mine) mine.timer = setTimeout(() => void tryNow(path, false), retryAfter(mine.failures++));
}

/** Tries once more. `asked`: the person did, so they also hear that it failed again. */
function tryNow(path: string, asked: boolean): Promise<void> {
  const mine = left.get(path);
  if (!mine) return Promise.resolve();
  mine.asked ||= asked;
  mine.trying ??= write(path, mine).finally(() => {
    mine.trying = null;
  });
  return mine.trying;
}

async function write(path: string, mine: Left): Promise<void> {
  if (mine.timer) clearTimeout(mine.timer);
  mine.timer = null;
  try {
    const landed = await land(mine.client, path, prettyXml(mine.xml), null, mine.hash);
    // Its editor was opened meanwhile and has the change: it says how the diagram stands.
    if (left.get(path) !== mine) return;
    letGo(path);
    keepChange(path, null);
    diagramChanged(landed.path);
    if (landed.how === "saved") useWorkspace.getState().toast(`Saved “${titleOfPath(path)}”`);
    else tellLanded(path, landed);
  } catch (err) {
    if (left.get(path) !== mine) return;
    if (mine.asked) tellNotSaved(path, message(err));
    mine.asked = false;
    if (!mine.timer) tryLater(path);
  }
}
