// Makes a file and hands it to the host: one at a time for an editor, watched while it is made, and stopped when the person says so.
// However it ends, the person is told: by the host where the file went, here what could not be written exactly, or why there is none.

import type { ExportJob, Progress } from "../../export/job.ts";
import type { SlidesHost } from "../host.ts";
import type { Exported } from "../session/exporting.ts";
import type { ExportWatch } from "./watch.ts";

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What a writer says of one thing ("the picture `assets/a.png` was not found") as a sentence for a person. */
const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`.replace(/`([^`]*)`/g, "“$1”").replace(/[^.!?]$/, "$&.");

/** What could not be written exactly: the only thing, or how many there are and the first of them. */
const inexact = (warnings: Exported["warnings"]): string => {
  const first = sentence(warnings[0]?.message ?? "");
  return `${plural(warnings.length, "thing")} could not be written exactly. ${warnings.length > 1 ? `The first: ${first}` : first}`;
};

/**
 * Makes a file with `make` and gives it to the host; there is none yet when `make` answers null, because the person is asked something
 * first. `watch` is told how far it is; without one (no window) there is nobody to show it to, or to stop it.
 */
export async function makeFile(host: Pick<SlidesHost, "deliver" | "notify">, make: (job: ExportJob) => Promise<Exported | null> | Exported | null, watch?: ExportWatch): Promise<void> {
  const tell = (message: string): void => host.notify?.(message);
  if (watch?.getSnapshot()) {
    tell("Another file is still being made. Wait until it is ready, or cancel it in the top bar.");
    return;
  }
  const stop = new AbortController();
  const { signal } = stop;
  // One that was cancelled is let go at once: what it is still drawing ends by itself, and no longer shows.
  const cancelled = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  const show = (now: Progress): void => {
    if (!signal.aborted) watch?.show({ ...now, cancel: () => stop.abort() });
  };
  show({ doing: "Preparing the file", done: 0, total: 0 });
  try {
    const made = await Promise.race([make({ signal, progress: show }), cancelled]);
    if (!made) return;
    const { file, warnings } = made;
    watch?.show({ doing: "Saving the file", done: 0, total: 0, cancel: null });
    await host.deliver(file);
    // Where the file went is for the host to say; what could not be written exactly is for the editor.
    if (warnings.length > 0) tell(`${file.name}: ${inexact(warnings)}`);
  } catch (error) {
    if (signal.aborted) tell("The export was cancelled. No file was made.");
    else host.notify?.(`The export failed: ${error instanceof Error ? error.message : String(error)}`, "failed");
  } finally {
    watch?.show(null);
  }
}
