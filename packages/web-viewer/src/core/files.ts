// The files a person looks for by name: slides, whiteboards, diagrams, LaTeX
// documents, PDFs and other papers. Pictures belong to the pages that show
// them, and settings to the app.

import type { FileKind } from "../render/index";
import { fold, wordsOf, nearly } from "../search/words";
import { fileKind, fileTitle, projectOf } from "./paths";

export interface FileInfo {
  /** What opens it: the file, or a LaTeX document's main file. */
  path: string;
  title: string;
  kind: FileKind;
  /** The project's folder, or "". */
  project: string;
  /** The folder it is listed in. */
  folder: string;
  /** A LaTeX document's own folder: all that lies in it belongs to it. */
  holds?: string;
}

const PAPERS = /\.(?:docx?|xlsx?|pptx?|od[tsp]|rtf|epub|zip|tar|gz|7z|csv|tsv|txt|html?|ics|mp3|wav|m4a|ogg|flac|mp4|mov|webm|mkv|avi)$/i;
const TEX = /\.tex$/i;

const folderOf = (path: string): string => path.split("/").slice(0, -1).join("/");
const nameIn = (path: string): string => path.split("/").pop() ?? path;

export function filesIn(paths: Iterable<string>): FileInfo[] {
  const all = [...paths];
  const documents = latexIn(all);
  const holds = new Set(documents.map((document) => document.holds!));
  const inside = (path: string) => {
    for (let folder = folderOf(path); folder; folder = folderOf(folder)) if (holds.has(folder)) return true;
    return false;
  };
  const out = documents;
  for (const path of all) {
    const kind = fileKind(path);
    const listed = kind === "deck" || kind === "board" || kind === "diagram" || kind === "pdf" || TEX.test(path) || (kind === "other" && PAPERS.test(path));
    if (listed && !inside(path)) out.push({ path, title: fileTitle(path), kind, project: projectOf(path), folder: folderOf(path) });
  }
  return out;
}

/**
 * LaTeX documents, told by names alone, for their texts are not fetched: a
 * folder with a `main.tex` or with settings, or else the highest one that
 * holds LaTeX. One inside another belongs to it, unless it has settings.
 */
function latexIn(paths: readonly string[]): FileInfo[] {
  const settings = new Set<string>();
  const main = new Map<string, string>();
  const first = new Map<string, string>();
  for (const path of paths) {
    const folder = folderOf(path);
    // Loose files at the top of the vault, of the library or of a project make no document.
    if (!folder || folder === "library" || /^projects\/[^/]+$/.test(folder)) continue;
    const name = nameIn(path).toLowerCase();
    if (name === "kasten-latex.yaml") settings.add(folder);
    if (name === "main.tex") main.set(folder, path);
    if (TEX.test(name) && !(first.get(folder)! < path)) first.set(folder, path);
  }
  const sure = new Set([...settings, ...main.keys()]);
  const above = (folder: string, among: { has(folder: string): boolean }): boolean => {
    for (let up = folderOf(folder); up; up = folderOf(up)) if (among.has(up)) return true;
    return false;
  };
  const out: FileInfo[] = [];
  for (const folder of new Set([...sure, ...first.keys()])) {
    if (settings.has(folder) ? !first.has(folder) : above(folder, sure) || (!main.has(folder) && above(folder, first))) continue;
    out.push({ path: main.get(folder) ?? first.get(folder)!, title: nameIn(folder), kind: "latex", project: projectOf(`${folder}/x`), folder: folderOf(folder), holds: folder });
  }
  return out;
}

/** Whether every word asked for begins a word of the file's name; a long one may have a slip of the finger in it. */
export function namedBy(file: FileInfo, words: string): boolean {
  const own = wordsOf(file.title);
  const asked = wordsOf(words);
  return asked.length > 0 && asked.every((word) => own.some((one) => one.startsWith(word) || (word.length >= 5 && nearly(word, one, 1))));
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
export const byName = (a: { title: string; path: string }, b: { title: string; path: string }): number => collator.compare(a.title, b.title) || (a.path < b.path ? -1 : 1);

/** A name that is just what was asked comes first, then one that begins with it. */
export const byFit = (words: string) => {
  const asked = fold(words).trim();
  const fit = ({ title }: FileInfo) => (fold(title) === asked ? 0 : fold(title).startsWith(asked) ? 1 : 2);
  return (a: FileInfo, b: FileInfo): number => fit(a) - fit(b) || byName(a, b);
};
