// Several decks as files, one after the other: each is made as its own editor's Export makes it, and goes to the Downloads folder as that
// does, under a name that is free there. A deck that cannot be made is named and the others go on; a cancel keeps the files there are.
// Loaded when first wanted: it carries what the deck editor makes files with.

import { EditorSession, type SlidesHost } from "@kasten-slides/react";
import { DeckEngine, loadSlides, setReferences } from "@kasten-slides/wasm";

import type { DeckInfo, VaultClient } from "../../lib/vault/types";
import { flushPath } from "../workspace/page/open-page";
import type { Done } from "./deck-bulk";
import { kastenHost } from "./kasten-host";

export type ExportFormat = "pdf" | "pptx";

interface Job {
  signal: AbortSignal;
  /** Told as each deck is begun: which one it is, from 1. */
  progress?(now: number, total: number): void;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Ends with the signal, though `work` goes on for a moment by itself. */
function orStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** Makes the file of one deck and saves it; answers where it went and what could not be written exactly, in words. */
async function exportOne(client: VaultClient, path: string, format: ExportFormat, signal: AbortSignal): Promise<{ where: string; inexact: string[] }> {
  // What is still being typed in the deck is in the file too.
  await flushPath(path);
  const { text, hash } = await client.deck(path);
  // The host of an open deck, but for saving: this one is only read. What it would say in passing is no news here.
  const host: SlidesHost = { ...kastenHost(client, path, hash, () => {}), save: async () => ({ status: "saved" }) };
  const session = new EditorSession(DeckEngine.open(text), host);
  try {
    const made = await orStopped(format === "pdf" ? session.exports.pdf({ steps: "final", notes: false }, { signal }) : session.exports.pptx({}, { signal }), signal);
    const { name, bytes, type } = made.file;
    return { where: await client.saveDownload(name, bytes, type), inexact: made.warnings.map(({ message }) => message) };
  } finally {
    // After a cancel it waits for what is still being drawn, which nobody else has to.
    const gone = session.dispose();
    if (!signal.aborted) await gone;
  }
}

const quoted = (titles: readonly string[]) => {
  const names = titles.slice(0, 3).map((title) => `“${title}”`);
  if (titles.length > 3) names.push(`${titles.length - 3} more`);
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
};
const counted = (n: number) => `${n.toLocaleString()} ${n === 1 ? "deck" : "decks"}`;
/** The folder a file was saved in; a browser does not say where that is. */
const folderOf = (where: string) => /^(.+)[\\/][^\\/]+$/.exec(where)?.[1];

/** Saves each deck as a file of its own. */
export async function exportDecks(client: VaultClient, decks: readonly DeckInfo[], format: ExportFormat, { signal, progress }: Job): Promise<Done> {
  const made: string[] = [];
  const left: string[] = [];
  let why = "";
  const inexact: string[] = [];
  try {
    await loadSlides();
    // A deck's citations are written from the vault's bibliography, which has to be there first.
    await client.references().then(setReferences, () => {
      // Without it a citation shows its key, as in the editor.
    });
    for (const [i, deck] of decks.entries()) {
      signal.throwIfAborted();
      progress?.(i + 1, decks.length);
      try {
        const file = await exportOne(client, deck.path, format, signal);
        made.push(file.where);
        inexact.push(...file.inexact.map((what) => `“${deck.title}”: ${what}`));
      } catch (error) {
        signal.throwIfAborted();
        left.push(deck.title);
        why ||= message(error);
      }
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  }
  const kind = format === "pdf" ? "PDF" : "PowerPoint";
  const failures = left.length > 0 ? `; ${quoted(left)} could not be: ${why}` : "";
  if (signal.aborted) return { text: `The export was cancelled. ${made.length === 0 ? "No file was made" : `${made.length.toLocaleString()} of ${counted(decks.length)} were saved`}${failures}`, unfinished: true };
  if (made.length === 0) return { text: `Not exported: ${quoted(left)}: ${why}`, failed: true, unfinished: true };
  const folder = folderOf(made[0]!);
  const loss = inexact.length === 0 ? "" : `. Not written exactly: ${inexact[0]!}${inexact.length > 1 ? ` (and ${(inexact.length - 1).toLocaleString()} more)` : ""}`;
  return { text: `Saved ${counted(made.length)} as ${kind}${folder ? ` in ${folder}` : ""}${failures}${loss}`, ...(left.length > 0 ? { unfinished: true } : {}) };
}
