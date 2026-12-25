// Markdown files, an app's export or a folder dropped on the window, where no
// page or board takes them: the desktop app copies them into its cache (the
// webview gives no path to read them from), a piece at a time so a large one
// never stands in memory, and Import looks at the copy and shows what would
// come in before anything does.

import { dropPiece, inTauri, startDrop } from "../../lib/api";
import { useWorkspace } from "../workspace/store";
import { lookAt, openImport, useImportJob } from "./job";

const NOTE = /\.(md|markdown|enex|zip|bear2bk|json)$/i;
/** One file that holds many notes, which Import reads by itself. */
const EXPORT = /\.(enex|zip|bear2bk|json)$/i;

/** Whether a drop holds notes to import: a folder, Markdown files, or an app's export. */
export function carriesNotes(data: DataTransfer): boolean {
  if ([...(data.files ?? [])].some((file) => NOTE.test(file.name))) return true;
  return [...(data.items ?? [])].some((item) => item.kind === "file" && item.webkitGetAsEntry?.()?.isDirectory);
}

/** The types under which a folder, Markdown or an app's export is dragged: while it is, a file's name is hidden. */
export const NOTE_TYPES = /^(|text\/(markdown|plain|x-markdown|xml)|application\/(zip|x-zip-compressed|x-zip|json|xml|enex\+xml))$/;

interface Picked {
  rel: string;
  file: File;
}

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((done, fail) => entry.file(done, fail));

/** What of Obsidian's own folder says which notes are days. */
const SETTINGS = /(^|\/)\.obsidian\/([^/]+\.json|plugins\/periodic-notes\/data\.json)$/;

/** Every file below `entry`, with paths from `prefix`. Of a hidden folder or
 * file only the name goes along, so the import can say that it was left out. */
async function walk(entry: FileSystemEntry, prefix: string, out: Picked[]): Promise<void> {
  const rel = `${prefix}${entry.name}`;
  if ((entry.name.startsWith(".") && entry.name !== ".obsidian") || entry.name === "node_modules") {
    out.push({ rel, file: new File([], entry.name) });
    return;
  }
  if (entry.isFile) {
    out.push({ rel, file: await fileOf(entry as FileSystemFileEntry) });
    return;
  }
  if (!entry.isDirectory) return;
  const inside: Picked[] = [];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));
    if (batch.length === 0) break;
    for (const child of batch) await walk(child, `${rel}/`, inside);
  }
  for (const one of inside) if (entry.name !== ".obsidian" || SETTINGS.test(one.rel)) out.push(one);
}

/** What was dropped as a name and files: one folder is its own name, with
 * paths inside it; loose files are "Dropped notes". */
export async function readDrop(entries: FileSystemEntry[]): Promise<{ name: string; files: Picked[] }> {
  const files: Picked[] = [];
  for (const entry of entries) await walk(entry, "", files);
  const only = entries.length === 1 && entries[0]!.isDirectory ? entries[0]!.name : null;
  if (!only) return { name: "", files };
  return { name: only, files: files.map((f) => ({ ...f, rel: f.rel.slice(only.length + 1) })) };
}

/** How much of a file is read and handed over at a time. */
const PIECE = 4 * 1024 * 1024;
/** How many files are handed over side by side: most are small, and each waits for an answer. */
const AT_ONCE = 4;

/** Hands `files` over to the app piece by piece, saying how many bytes are done; stops when `step` says so. */
export async function copyDrop(files: readonly Picked[], hand: (rel: string, first: boolean, bytes: Uint8Array) => Promise<void>, step: (done: number, total: number) => boolean): Promise<void> {
  const total = files.reduce((sum, { file }) => sum + file.size, 0);
  let done = 0;
  let next = 0;
  let going = step(0, total);
  const worker = async () => {
    while (going && next < files.length) {
      const { rel, file } = files[next++]!;
      for (let at = 0; going && (at === 0 || at < file.size); at += PIECE) {
        const bytes = new Uint8Array(await file.slice(at, at + PIECE).arrayBuffer());
        await hand(rel, at === 0, bytes);
        done += bytes.length;
        going &&= step(done, total);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } finally {
    going = false;
  }
  if (next < files.length || done < total) throw new Error("The copy was stopped");
}

/** Takes the entries now, while the drop event lets them be read, then opens Import, which copies them and looks at them. */
export function importDrop(data: DataTransfer): void {
  const { toast } = useWorkspace.getState();
  if (!inTauri()) {
    toast("Drop a folder of notes on the desktop app to import it");
    return;
  }
  if (useImportJob.getState().busy) {
    toast("Another import is under way. Drop this again when it is done", { label: "Open Import", run: openImport });
    return;
  }
  const entries = [...data.items].map((item) => item.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e));
  const reading = readDrop(entries);
  openImport();
  void lookAt(entries.length === 1 ? entries[0]!.name : "Dropped notes", async (step) => {
    const { name, files } = await reading;
    const folder = await startDrop(name);
    await copyDrop(files, (rel, first, bytes) => dropPiece(folder, rel, first, bytes), step);
    const only = files.length === 1 && EXPORT.test(files[0]!.rel) ? files[0]!.rel : null;
    return only ? `${folder}/${only}` : folder;
  });
}
