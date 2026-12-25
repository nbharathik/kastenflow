// Bulk actions on the Card Library's selection, the sidebar's picked pages
// and the Inbox's picked captures. Each goes note by note through the
// vault client or the workspace store, so every change is an ordinary core
// op; one failure skips one note. Each gives one notice for all, with one
// Undo that takes the whole action back.

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import type { NoticeHow } from "../workspace/notices";
import { restoreFrom } from "../workspace/restore-from";
import { putBack, spotOf, type Spot } from "../workspace/placing";
import { reloadLists } from "../workspace/reload";
import { tagsBack } from "../workspace/tags-back";
import { ancestors, movable, noteAt, projectFolder } from "../workspace/tree";
import type { UndoAction } from "../workspace/undo";
import { insist, undoMany } from "../workspace/undo-many";

/** What a bulk action did: the notice, and how to take it all back. */
export interface Done {
  text: string;
  undo?: UndoAction["run"];
}

export interface BulkDeps {
  client: VaultClient;
  /** The notes as they are now (the store's list). */
  notes: () => NoteMeta[];
  noteChanged(meta: NoteMeta): void;
  /** Reloads the store's whole list. */
  refresh(): Promise<void>;
  /** The store's move and trash, quiet (the action gives one notice for
   * all): the note's new path, or null when it failed, which the store
   * reports itself. */
  move(path: string, project: string | null): Promise<string | null>;
  trash(path: string): Promise<string | null>;
  /** Called after each note, for a progress count. */
  progress?(done: number, total: number): void;
  /** What the summaries call the notes: cards in the library, pages in the sidebar. */
  noun?: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** Whether a path is a project's own page, in the vault or in its trash. */
const isWhole = (path: string) => path.endsWith("/_project.md");
/** "3 pages", "2 projects", "1 project and 2 pages": a project is called one, as everything in it goes along with it. */
export function counted(paths: readonly string[], noun: string): string {
  const whole = paths.filter(isWhole).length;
  const rest = paths.length - whole;
  return [whole > 0 && plural(whole, "project"), (rest > 0 || whole === 0) && plural(rest, noun)].filter(Boolean).join(" and ");
}
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** "#Idea " as a tag, or null when it is not one: letters, digits, - _ and /. */
export function cleanTag(text: string): string | null {
  const tag = text.trim().replace(/^#+/, "");
  return /^[\p{L}\p{N}_\-/]+$/u.test(tag) ? tag : null;
}

/** " (2 already had it; 1 failed: reason)" style endings. */
function tail(parts: (string | false)[]): string {
  const shown = parts.filter(Boolean);
  return shown.length ? ` (${shown.join("; ")})` : "";
}

/** Up to this many changed notes go into the store one by one; past it,
 * one reload is cheaper than re-sorting a big list for each. */
const ONE_BY_ONE = 5;

/** Changes the tags of each of `paths` as `edit` says, taking the results
 * into the store; the notes it changed, and the reasons any failed. */
async function retag(deps: BulkDeps, paths: readonly string[], edit: (note: NoteMeta | undefined) => [string[], string[]] | null) {
  const byPath = new Map(deps.notes().map((n) => [n.path, n]));
  const changed: NoteMeta[] = [];
  const failed: string[] = [];
  let skipped = 0;
  for (const [i, path] of paths.entries()) {
    const change = edit(byPath.get(path));
    if (!change) skipped++;
    else {
      try {
        changed.push((await deps.client.setTags(path, ...change)).meta);
      } catch (err) {
        failed.push(errorText(err));
      }
    }
    deps.progress?.(i + 1, paths.length);
  }
  await takeIn(deps, changed);
  return { changed: changed.map((n) => n.path), failed, skipped };
}

const has = (note: NoteMeta | undefined, tag: string) => note?.tags.find((t) => t.toLowerCase() === tag.toLowerCase());

/** What each of `paths` is called now, to say later which could not be taken back. */
const namesOf = (notes: readonly NoteMeta[], paths: readonly string[]) =>
  new Map(
    paths.map((path) => {
      const note = noteAt(notes, path);
      return [path, note ? titleOf(note) : path];
    }),
  );

/** The undo of `retag`: `edit` for each note it changed, as long as the note is still there and `edit` has something to change. */
function untag(deps: BulkDeps, paths: readonly string[], edit: (note: NoteMeta) => [string[], string[]] | null): UndoAction["run"] | undefined {
  if (paths.length === 0) return undefined;
  const found = (path: string) => noteAt(deps.notes(), path);
  const names = namesOf(deps.notes(), paths);
  const changed: NoteMeta[] = [];
  return undoMany(paths, {
    name: (path) => names.get(path)!,
    back: async (path) => {
      const note = found(path);
      const change = note && edit(note);
      if (!change) return false;
      changed.push((await deps.client.setTags(path, ...change)).meta);
      return true;
    },
    did: "put back",
    gone: "had changed since",
    then: () => takeIn(deps, changed.splice(0)),
  });
}

/** Takes changed notes into the store. */
async function takeIn(deps: BulkDeps, changed: readonly NoteMeta[]): Promise<void> {
  if (changed.length > ONE_BY_ONE) await deps.refresh();
  else changed.forEach(deps.noteChanged);
}

/** Adds `tag` to each note that lacks it; Undo takes it off those again. */
export async function addTag(deps: BulkDeps, paths: string[], tag: string): Promise<Done> {
  const { changed, failed, skipped } = await retag(deps, paths, (note) => (has(note, tag) ? null : [[tag], []]));
  return {
    text: `Tagged ${counted(changed, deps.noun ?? "card")} #${tag}${tail([skipped > 0 && `${skipped} already had it`, failed.length > 0 && `${failed.length} failed: ${failed[0]}`])}`,
    undo: untag(deps, changed, (note) => (has(note, tag) ? [[], [tag]] : null)),
  };
}

/** Takes `tag` off each note that has it; Undo puts it back. */
export async function removeTag(deps: BulkDeps, paths: string[], tag: string): Promise<Done> {
  const before = new Map<string, readonly string[]>();
  const { changed, failed, skipped } = await retag(deps, paths, (note) => {
    const found = has(note, tag);
    if (!found || !note) return null;
    before.set(note.path, note.tags);
    return [[], [found]];
  });
  return {
    text: `Took #${tag} off ${counted(changed, deps.noun ?? "card")}${tail([skipped > 0 && `${skipped} didn't have it`, failed.length > 0 && `${failed.length} failed: ${failed[0]}`])}`,
    undo: untag(deps, changed, (note) => {
      const was = before.get(note.path) ?? [];
      return has(note, tag) ? null : tagsBack(was, note.tags, [was.find((t) => t.toLowerCase() === tag.toLowerCase()) ?? tag]);
    }),
  };
}

/** Moves each page and card to a project, or with null to Pages. Sub-pages
 * of a page that moves go with it; journal days and projects stay. Undo
 * puts each back where it was, inside its page if it was in one. */
export async function moveTo(deps: BulkDeps, paths: string[], project: string | null, where: string): Promise<Done> {
  const notes = deps.notes();
  const chosen = paths.map((p) => notes.find((n) => n.path === p)).filter((n): n is NoteMeta => Boolean(n));
  const here = (n: NoteMeta) => (project ? n.project === project : !n.project && n.path.startsWith("library/"));
  const fixed = chosen.filter((n) => !movable(n));
  const already = chosen.filter((n) => movable(n) && here(n));
  const moving = chosen.filter((n) => movable(n) && !here(n));
  const going = new Set(moving.map((n) => n.path));
  const todo = moving.filter((n) => !ancestors(notes, n).some((a) => going.has(a.path)));
  const back: [string, Spot][] = [];
  for (const [i, note] of todo.entries()) {
    const spot = spotOf(notes, note.path);
    const to = await deps.move(note.path, project);
    if (to && spot) back.push([to, spot]);
    deps.progress?.(i + 1, todo.length);
  }
  // A failed move the store reported itself; that note is still where it was.
  const now = new Set(deps.notes().map((n) => n.path));
  const moved = moving.filter((n) => !now.has(n.path));
  const extra = tail([
    already.length > 0 && `${already.length} ${already.length === 1 ? "was" : "were"} there already`,
    fixed.length > 0 && `${plural(fixed.length, "journal day or project", "journal days or projects")} can't move`,
    moving.length > moved.length && `${moving.length - moved.length} failed`,
  ]);
  const what = moved.length === 1 && !extra ? `“${titleOf(moved[0]!)}”` : plural(moved.length, deps.noun ?? "card");
  return {
    text: `Moved ${what} to ${where}${extra}`,
    undo: back.length ? putAllBack(back, deps.notes, (path) => (spotOf(deps.notes(), path)?.project ?? null) === project) : undefined,
  };
}

/** The undo of a move of several: each back at its spot. One that `here` says was moved on since stays where it is. */
export function putAllBack(moved: readonly [string, Spot][], notes: () => readonly NoteMeta[], here: (path: string) => boolean): UndoAction["run"] {
  const names = namesOf(notes(), moved.map(([path]) => path));
  return undoMany(moved, {
    name: ([path]) => names.get(path)!,
    back: async ([path, spot]) => noteAt(notes(), path) !== undefined && here(path) && insist((say) => putBack(path, spot, say)),
    did: "put back",
    gone: "was moved on since",
  });
}

/** Puts the notes on a board, in the order given, laid out in a grid. Undo takes off the ones it added; the notes stay. */
export async function addToBoard(deps: BulkDeps, paths: string[], board: { path: string; title: string }): Promise<Done> {
  const added = await deps.client.addToBoard(board.path, paths, "grid");
  const already = added.nodes.length - added.created.length;
  return {
    text: `Added ${plural(added.created.length, deps.noun ?? "card")} to “${board.title}”${tail([already > 0 && `${already} ${already === 1 ? "was" : "were"} on it already`])}`,
    undo: added.created.length
      ? async (tell) => {
          await deps.client.boardApply(board.path, [{ kind: "remove", ids: added.created }]);
          tell(`Took ${plural(added.created.length, deps.noun ?? "card")} off “${board.title}”`);
          return true;
        }
      : undefined,
  };
}

/** Trashing more notes than this at once asks first. */
const ASK_OVER = 5;

const isProject = (path: string) => projectFolder(path) !== null;

/** Whether a question comes before `paths` go to the trash: for many, and for a project, which takes everything in it along. */
export const asksBeforeTrash = (paths: readonly string[]): boolean => paths.length > ASK_OVER || paths.some(isProject);

/** Moves each note to the trash; Undo brings them all back. */
export async function trashAll(deps: BulkDeps, paths: string[]): Promise<Done> {
  const titles = new Map(deps.notes().map((n) => [n.path, titleOf(n)]));
  const trashed: string[] = [];
  const called = new Map<string, string>();
  let failed = 0;
  // Projects first, so that what was picked inside one goes with it and comes back with it.
  const order = [...paths.filter(isProject), ...paths.filter((p) => !isProject(p))];
  for (const [i, path] of order.entries()) {
    // One may have gone already, with its page or its project.
    if (!deps.notes().some((n) => n.path === path)) {
      if (!titles.has(path)) failed++;
    } else {
      const to = await deps.trash(path);
      if (to) {
        trashed.push(to);
        called.set(to, titles.get(path) ?? path);
      } else failed++;
    }
    deps.progress?.(i + 1, paths.length);
  }
  let there: ReadonlySet<string> | null = null;
  const what = trashed.length === 1 && failed === 0 && paths.length === 1 ? `“${titles.get(paths[0]!) ?? paths[0]}”` : counted(trashed, deps.noun ?? "card");
  // A project takes everything in it along.
  const whole = trashed.filter(isWhole).length;
  const along = whole === 0 ? "" : `, with everything in ${whole < trashed.length ? (whole === 1 ? "the project" : "the projects") : whole === 1 ? "it" : "them"},`;
  return {
    text: `Moved ${what}${along} to the trash${tail([failed > 0 && `${failed} failed`])}`,
    undo: trashed.length
      ? undoMany(trashed, {
          name: (to) => called.get(to)!,
          first: async () => {
            const list = await deps.client.listTrash().catch(() => null);
            there = list && new Set(list.map((item) => item.trashed));
          },
          back: async (to) => (!there || there.has(to)) && Boolean(await restoreFrom(deps.client, to)),
          did: "restored",
          gone: "was already back",
          // A project brings its boards, decks and diagrams back too.
          then: () => (whole > 0 ? reloadLists() : deps.refresh()),
        })
      : undefined,
  };
}

/** Shows what a bulk action did, with its Undo. */
export function announce(done: Done, toast: (text: string, how?: NoticeHow) => void): void {
  const { undo } = done;
  toast(done.text, undo ? { label: "Undo", run: undo } : undefined);
}

/** The project a new board belongs in: the one every note shares, if any. */
export function sharedProject(notes: NoteMeta[]): string | null {
  const first = notes[0]?.project ?? null;
  return first && notes.every((n) => n.project === first) ? first : null;
}
