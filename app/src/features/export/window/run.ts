// One export under way: pages read, the file written and saved. It belongs to the window, not to the dialog: closed, the export goes on
// and a small notice says how far it is.

import { create } from "zustand";

import { said } from "../../../lib/said";
import { saySaved } from "../../../lib/saved-file";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import type { ExportChoices, ExportSet, PageFormat, Progress, Writer } from "../types";
import { chosen, written, type Pages } from "./choices";
import { readPages } from "./read";

const WRITERS: Record<PageFormat, () => Promise<{ write: Writer }>> = {
  pdf: () => import("../pdf"),
  word: () => import("../word"),
  html: () => import("../html"),
  markdown: () => import("../markdown"),
};

export interface Order {
  client: VaultClient;
  pages: Pages;
  choices: ExportChoices;
  /** The pages as the preview read them, when it read them all. */
  set: ExportSet | null;
  /** Hands the pages to the computer's print dialog instead of saving a file. */
  print?: boolean;
}

interface Run {
  title: string;
  now: Progress;
  cancel(): void;
}

export const useExportRun = create<{ run: Run | null }>()(() => ({ run: null }));

/** The notice that stands for the dialog once it is closed, by its id. */
let notice: number | null = null;

const progressWords = ({ title, now }: Run) => `Exporting ${title}: ${howFar(now)}`;

/** "Reading the pages, 3 of 12" */
export const howFar = ({ doing, done, total }: Progress): string => (total > 1 ? `${doing}, ${Math.min(done + 1, total)} of ${total}` : doing);

/** The dialog was closed: a notice says how far the export is, with Cancel. */
export function goOnInNotice(): void {
  const { run } = useExportRun.getState();
  if (!run || notice !== null) return;
  useWorkspace.getState().toast(progressWords(run), { busy: true, action: { label: "Cancel", run: run.cancel } });
  notice = useWorkspace.getState().toasts.at(-1)?.id ?? null;
}

function tell(now: Progress): void {
  const { run } = useExportRun.getState();
  if (!run) return;
  const next = { ...run, now };
  useExportRun.setState({ run: next });
  if (notice !== null) useWorkspace.setState((s) => ({ toasts: s.toasts.map((t) => (t.id === notice ? { ...t, text: progressWords(next) } : t)) }));
}

/** How many things did not come along as they are, in words; none when all did. */
export function missedWords(missed: readonly string[]): string {
  if (missed.length === 0) return "";
  return missed.length === 1 ? "1 thing could not come along as it is" : `${missed.length} things could not come along as they are`;
}

/** Makes and saves an export, one at a time. Answers what went wrong when the dialog is still there to say it, else null. */
export async function runExport(order: Order): Promise<string | null> {
  const { client, pages, choices, set, print } = order;
  if (useExportRun.getState().run) return "Another export is still going on";
  const stop = new AbortController();
  const job = { signal: stop.signal, progress: tell };
  useExportRun.setState({ run: { title: pages.title, now: { doing: "Reading the pages", done: 0, total: 0 }, cancel: () => stop.abort() } });
  const over = (): boolean => {
    const alone = notice !== null;
    if (notice !== null) useWorkspace.getState().dismiss(notice);
    notice = null;
    useExportRun.setState({ run: null });
    return alone;
  };
  try {
    const as = written(choices);
    const all = set ?? (await readPages(client, pages, as.theme, job));
    if (print) {
      const { printSet } = await import("../print");
      stop.signal.throwIfAborted();
      over();
      // It answers when the dialog closes, which nothing here waits for.
      printSet(chosen(all, as), as).catch(said("Could not print"));
      return null;
    }
    tell({ doing: "Writing the file", done: 0, total: 0 });
    const { write } = await WRITERS[as.format]();
    stop.signal.throwIfAborted();
    const made = await write(chosen(all, as), as, job);
    const { deliver } = await import("./deliver");
    const { where, name } = await deliver(client, made, job);
    over();
    // What the preview has read, the dialog has said already.
    const missed = set ? [] : all.missed;
    saySaved(where, name, missed.length > 0 ? { note: missedWords(missed), details: missed.join("\n") } : {});
    return null;
  } catch (err) {
    const alone = over();
    if (stop.signal.aborted) return null;
    const reason = err instanceof Error ? err.message : String(err);
    if (!alone) return reason;
    useWorkspace.getState().toast(`Could not export ${pages.title}`, { failed: true, details: reason, again: () => runAgain(order) });
    return null;
  }
}

/** "Try again" in the notice: it goes on in one. */
function runAgain(order: Order): void {
  void runExport(order);
  goOnInNotice();
}
