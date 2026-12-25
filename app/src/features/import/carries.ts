// Whether what is dragged over the window or dropped on it is for Import. Only
// this is there from the start; what copies the files comes with the first drop.

import { inTauri } from "../../lib/api";
import { said } from "../../lib/said";
import { useWorkspace } from "../workspace/store";

const NOTE = /\.(md|markdown|enex|zip|bear2bk|json)$/i;

/** Whether a drop holds notes to import: a folder, Markdown files, or an app's export. */
export function carriesNotes(data: DataTransfer): boolean {
  if ([...(data.files ?? [])].some((file) => NOTE.test(file.name))) return true;
  return [...(data.items ?? [])].some((item) => item.kind === "file" && item.webkitGetAsEntry?.()?.isDirectory);
}

/** The types under which a folder, Markdown or an app's export is dragged: while it is, a file's name is hidden. */
export const NOTE_TYPES = /^(|text\/(markdown|plain|x-markdown|xml)|application\/(zip|x-zip-compressed|x-zip|json|xml|enex\+xml))$/;

/** Takes the entries now, while the drop event lets them be read, and hands them to Import. */
export function importDrop(data: DataTransfer): void {
  if (!inTauri()) {
    useWorkspace.getState().toast("Drop a folder of notes on the desktop app to import it");
    return;
  }
  const entries = [...data.items].map((item) => item.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e));
  const hand = (): void => void import("./drop").then((m) => m.importEntries(entries)).catch(said("Could not load this part of the app", hand));
  hand();
}
