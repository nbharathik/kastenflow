// Pages not made yet. "New page" opens a draft: a place in a tab that says
// what the page will be (its kind, project or parent), with no file behind
// it. Its first input (typing, a title, an icon, a template, a project)
// makes the page, in one commit, and the tab follows it to its path. A
// draft left untouched leaves nothing behind. Drafts live in this window's
// memory only: a reload forgets them.

import type { NewNote, NoteFile } from "../../lib/vault/types";

/** What a draft becomes: the note to make, but for its body. A `day` (YYYY-MM-DD) makes it that day's page in the journal, with a `project` in the project's own. */
export type DraftSpec = Omit<NewNote, "date" | "body"> & { day?: string };

const PREFIX = "draft:";
/** The hash a draft's (empty) text carries, so its first save is known. */
export const DRAFT_HASH = "draft";

const specs = new Map<string, DraftSpec>();
/** Drafts made into notes: the note each first became, and back. */
const made = new Map<string, NoteFile>();
const madeFrom = new Map<string, string>();
let seq = 0;

/** Whether `path` is a draft's place rather than a note's. */
export const isDraft = (path: string | null | undefined): boolean => typeof path === "string" && path.startsWith(PREFIX);

/** A new draft, and its place's path. */
export function newDraft(spec: DraftSpec): string {
  const path = `${PREFIX}${Date.now().toString(36)}${(++seq).toString(36)}`;
  specs.set(path, spec);
  return path;
}

/** The draft of a journal day nobody wrote in yet: always the same one, so that typing a crash kept finds it again. Once its page was
 * made (and is gone, or the day would not be asked for) the day gets a new one. */
export function dayDraft(day: string, project: string | null = null): string {
  const of = project === null ? "" : `@${project}`;
  let path = `${PREFIX}day-${day}${of}`;
  for (let n = 2; made.has(path); n++) path = `${PREFIX}day-${day}-${n}${of}`;
  if (!specs.has(path)) specs.set(path, { kind: "journal", title: day, day, ...(project === null ? {} : { project }) });
  return path;
}

/** What the draft at `path` will be, while it is one. */
export const draftSpec = (path: string | null | undefined): DraftSpec | undefined => (path ? specs.get(path) : undefined);

/** The note a draft became, once made. */
export const madeOf = (path: string): NoteFile | undefined => made.get(path);

/** Where `path` is now: a made draft's note, or itself. */
export const nowAt = (path: string): string => made.get(path)?.meta.path ?? path;

/** How many made drafts are remembered: a tab that still shows one is among the latest, and each holds the page's whole text. */
export const MOST_MADE = 100;

/** Records that the draft at `path` became `note`. */
export function markMade(path: string, note: NoteFile): void {
  specs.delete(path);
  made.set(path, note);
  madeFrom.set(note.meta.path, path);
  // The oldest are forgotten past the limit (a Map keeps the order things went in).
  while (made.size > MOST_MADE) {
    const [oldest, gone] = made.entries().next().value as [string, NoteFile];
    made.delete(oldest);
    if (madeFrom.get(gone.meta.path) === oldest) madeFrom.delete(gone.meta.path);
  }
}

/** One key for a draft and the page it became, so a view that shows the
 * draft goes on as the same view when the page is made. */
export const placeKey = (path: string): string => madeFrom.get(path) ?? path;

/** Has the drafts that were opened inside a page follow it where it went, so that their first word finds it. */
export function followDrafts(moves: ReadonlyMap<string, string>): void {
  for (const [path, spec] of specs) {
    const to = spec.parent ? moves.get(spec.parent) : undefined;
    if (to !== undefined) specs.set(path, { ...spec, parent: to });
  }
}

/** Forgets a draft that was never written in. */
export function dropDraft(path: string): void {
  specs.delete(path);
}

/** A draft's page as the editor opens it: nothing yet but what it was
 * asked to be. `starts` is the text its page will start with, if any. */
export function draftFile(path: string, starts = ""): NoteFile {
  const spec = specs.get(path) ?? { kind: "page", title: "" };
  const title = spec.title.trim();
  const lines = [title && `title: ${JSON.stringify(title)}`, spec.icon && `icon: ${JSON.stringify(spec.icon)}`].filter(Boolean);
  return {
    meta: {
      path,
      id: null,
      title,
      kind: spec.kind,
      icon: spec.icon ?? null,
      cover: null,
      parent: null,
      project: spec.project ?? null,
      tags: [],
      modified: 0,
      created: null,
      updated: null,
      excerpt: "",
      words: 0,
      props: {},
      locked: false,
    },
    text: starts ? starts : lines.length ? `---\n${lines.join("\n")}\n---\n` : "",
    hash: DRAFT_HASH,
  };
}
