// The browser preview's part for a whole project in the trash, as in
// kasten-core's trash (trash/project.rs): a project's page takes everything in
// the project's folder along, it is one row there with its counts, and it all
// comes back together. Nothing that is there is ever replaced.

import type { NoteFile, ProjectContents, Trashed } from "../../../lib/vault/types";
import { goingWith, projectFolder } from "../tree";
import { isSidecar } from "./annotation-text";
import { relinkBoards } from "./board-extras";
import { MemoryJournals } from "./memory-journals";
import type { Stored } from "./stored";

type Kept = "boards" | "decks" | "diagrams" | "drawings" | "sidecars";

const KEPT: readonly Kept[] = ["boards", "decks", "diagrams", "drawings", "sidecars"];

/** Which of the preview's lists the file at `path` is in; a note is in none of them. */
function listOf(path: string): Kept | null {
  if (path.endsWith(".canvas")) return "boards";
  if (path.endsWith(".deck")) return "decks";
  if (path.endsWith(".drawio")) return "diagrams";
  if (path.endsWith(".drawio.svg")) return "drawings";
  return isSidecar(path) ? "sidecars" : null;
}

/** What `paths` hold besides the project's page, counted as the core counts it. */
function counted(paths: readonly string[]): ProjectContents {
  const of = (list: Kept) => paths.filter((p) => listOf(p) === list).length;
  return { pages: paths.filter((p) => p.endsWith(".md") && !projectFolder(p)).length, boards: of("boards"), decks: of("decks"), diagrams: of("diagrams"), files: 0 };
}

export class MemoryProjectTrash extends MemoryJournals {
  /** Everything that goes to the trash with the project whose page is at `path`. */
  private async allOf(path: string, folder: string): Promise<string[]> {
    this.get(path);
    const notes = goingWith(await this.list(), path);
    const beside = (side: string) => notes.some((n) => side.startsWith(`${n.slice(0, -".md".length)}.`));
    const kept = KEPT.flatMap((list) => Object.keys(this.data[list] ?? {}).filter((p) => p.startsWith(folder) || (list === "sidecars" && beside(p))));
    return [...notes, ...kept];
  }

  async projectContents(path: string): Promise<ProjectContents> {
    const folder = projectFolder(path);
    if (!folder) throw new Error("Only a project's own page has a project to count");
    return counted(await this.allOf(path, folder));
  }

  override async trash(path: string): Promise<string> {
    const folder = projectFolder(path);
    if (!folder) return super.trash(path);
    const going = await this.allOf(path, folder);
    const when = this.freeStamp();
    for (const p of going) {
      const list = listOf(p);
      const text = list ? this.data[list]![p]! : this.data.files[p]!.text;
      this.data.trash[`.trash/${when}/${p}`] = { text, when, original: p };
      if (list) delete this.data[list]![p];
      else delete this.data.files[p];
    }
    this.persist();
    return `.trash/${when}/${path}`;
  }

  /** What went to the trash together with `entry`, by where it is there. */
  private wentWith(entry: { when: string }): [string, Stored["trash"][string]][] {
    return Object.entries(this.data.trash).filter(([, t]) => t.when === entry.when);
  }

  /** A project is one row, with what it holds. */
  override async listTrash(): Promise<Trashed[]> {
    const all = await super.listTrash();
    const pages = new Map(all.filter((t) => projectFolder(t.original)).map((t) => [t.when, t.trashed]));
    return all
      .filter((t) => !pages.has(t.when) || pages.get(t.when) === t.trashed)
      .map((t) => {
        if (!projectFolder(t.original)) return t;
        const project = counted(this.wentWith(t).map(([, went]) => went.original));
        return { ...t, inside: project.pages, project };
      });
  }

  /** The first folder for the project whose place is taken: `projects/trip-2/`. */
  private freeFolder(folder: string): string {
    const all = [...Object.keys(this.data.files), ...KEPT.flatMap((list) => Object.keys(this.data[list] ?? {}))];
    for (let n = 2; ; n++) {
      const next = `${folder.slice(0, -1)}-${n}/`;
      if (!all.some((p) => p.startsWith(next))) return next;
    }
  }

  /** `path`, or the first name beside it that is free. */
  private freeName(path: string): string {
    const list = listOf(path);
    const has = (p: string) => (list ? this.data[list]?.[p] !== undefined : this.data.files[p] !== undefined);
    if (!has(path)) return path;
    const cut = path.indexOf(".", path.lastIndexOf("/") + 1);
    for (let n = 2; ; n++) {
      const next = `${path.slice(0, cut)}-${n}${path.slice(cut)}`;
      if (!has(next)) return next;
    }
  }

  override async restore(trashed: string): Promise<NoteFile> {
    const entry = this.data.trash[trashed];
    const folder = entry ? projectFolder(entry.original) : null;
    if (!entry || !folder) return super.restore(trashed);
    const into = this.data.files[entry.original] ? this.freeFolder(folder) : folder;
    const moves: [string, string][] = [];
    for (const [key, went] of this.wentWith(entry)) {
      const to = this.freeName(went.original.startsWith(folder) ? into + went.original.slice(folder.length) : went.original);
      const list = listOf(to);
      if (list) (this.data[list] ??= {})[to] = went.text;
      else this.data.files[to] = { text: went.text, modified: this.now() };
      delete this.data.trash[key];
      moves.push([went.original, to]);
    }
    // The boards that came back show their own notes, wherever those are now.
    const boards = Object.fromEntries(moves.flatMap(([, to]) => (listOf(to) === "boards" ? [[to, this.data.boards![to]!]] : [])));
    for (const path of relinkBoards(boards, moves)) this.data.boards![path] = boards[path]!;
    this.persist();
    return this.get(`${into}_project.md`);
  }
}
