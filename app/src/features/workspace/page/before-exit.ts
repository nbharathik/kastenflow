// Before the app closes, restarts on another vault or a new version, or backs
// up, everything open is written, so what was typed a moment ago is in it.
// What could not be written is answered: whoever asked names it, and stops
// where going on would leave it behind. Its words are put away on this
// computer either way.

import { invoke } from "@tauri-apps/api/core";

import { listenHere } from "../../../lib/listen-here";
import { useWorkspace } from "../store";
import { NotSavedError, type NotSaved } from "./not-saved";
import { flushBeforeLeaving, keepNotSaved, unsavedNow } from "./open-page";
import { writeUnsavedNow } from "./unsaved";

/** How long saving may take before whoever waits for it hears that something is not saved. */
const WAIT_MS = 10_000;

export interface Written {
  /** The files that are not saved. */
  files: NotSaved[];
  /** No file waits, but something else is still being written (a picture, a chat). */
  busy: boolean;
  /** Whether the words that are not saved are at least on this computer. */
  kept: boolean;
}

export const allWritten = (written: Written): boolean => written.files.length === 0 && !written.busy;

/** Writes everything open, the last moments of typing too, for at most `WAIT_MS`. Never throws. */
export async function writeWaiting(): Promise<Written> {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const written = flushBeforeLeaving().then(
    () => void (done = true),
    // A page that could not write says so itself, and is among the files below.
    () => void (done = true),
  );
  await Promise.race([written, new Promise((over) => (timer = setTimeout(over, WAIT_MS)))]);
  clearTimeout(timer);
  keepNotSaved();
  const kept = writeUnsavedNow();
  const files = unsavedNow();
  return { files, busy: !done && files.length === 0, kept };
}

const answer = (id: number, files: readonly NotSaved[]): Promise<unknown> =>
  // Unheard, it counts as no answer: an update waits, and a backup takes what is written.
  invoke("pages_saved", { id, unsaved: files.map((file) => file.title.trim() || "Untitled") }).catch(() => {});

/** What the desktop app asks each window before something that goes on without it, a sync, a backup or an update: to write everything
 * open, or only whether something typed is not saved. Each window knows only what is typed in itself. Returns how to stop. */
export function answerForWindow(): () => void {
  const listening = [
    listenHere<number>("kasten://write-first", async ({ payload }) => {
      const { files, busy } = await writeWaiting();
      // Without an answer the app knows that saving is not done.
      if (!busy) await answer(payload, files);
    }),
    listenHere<number>("kasten://unsaved", ({ payload }) => void answer(payload, unsavedNow())),
  ];
  return () => {
    for (const one of listening) void one.then((stop) => stop(), () => {});
  };
}

async function commit(): Promise<void> {
  try {
    await useWorkspace.getState().client?.commitEdits();
  } catch {
    // Committed on exit instead.
  }
}

/** Writes everything open, then commits it. Answers the files that could not be saved; never throws. */
export async function writeEverything(): Promise<NotSaved[]> {
  const { files } = await writeWaiting();
  await commit();
  return files;
}

/** The same before a step that ends this window's work, such as another vault or a new version: throws a sentence naming what
 * could not be saved, so that the step is not taken without it. */
export async function writeEverythingOrStop(): Promise<void> {
  const written = await writeWaiting();
  if (written.files.length > 0) throw new NotSavedError(written.files);
  if (written.busy) throw new Error("Something is still being saved, so nothing else was done. Try again in a moment.");
  await commit();
}
