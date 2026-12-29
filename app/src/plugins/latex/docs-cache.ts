// The folders that hold LaTeX documents, as the app last said. `openKind`
// asks it whether a `.bib` file belongs to a document (a bibliography in a
// LaTeX folder opens in the editor; the vault's own reference list does not).

import { titleOfFile } from "../off";
import { latexBackend } from "./backend";
import type { LatexDoc } from "./types";

type Known = Pick<LatexDoc, "folder" | "title" | "mainPath">;

let known: readonly Known[] = [];
let folders: string[] = [];
let titles = new Map<string, string>();

/** The documents, as the app last said. */
export const knownDocs = (): readonly Known[] => known;

/** Reads the document folders from the app (quietly: a failed read keeps the old list). */
export async function refreshDocs(): Promise<void> {
  const backend = latexBackend();
  if (!backend) return;
  try {
    rememberDocs(await backend.docs());
  } catch {
    // Keeps the last list.
  }
}

export function rememberDocs(next: readonly Known[]): void {
  known = next;
  folders = next.map((d) => d.folder);
  titles = new Map(next.map((d) => [d.folder, d.title]));
}

/** Whether `path` lies inside a folder that holds a document. */
export const inLatexFolder = (path: string): boolean => folders.some((folder) => path.startsWith(`${folder}/`));

/** The document folder above `path`, innermost first. */
export function folderOf(path: string, all: readonly string[] = folders): string | null {
  let best: string | null = null;
  for (const folder of all) if (path.startsWith(`${folder}/`) && folder.length > (best?.length ?? 0)) best = folder;
  return best;
}

/** What a tab at `path` is called: its document's title, else the folder's name as people read it. */
export function docTitle(path: string): string {
  const folder = folderOf(path) ?? path.slice(0, Math.max(0, path.lastIndexOf("/")));
  return titles.get(folder)?.trim() || titleOfFile(folder || path);
}
