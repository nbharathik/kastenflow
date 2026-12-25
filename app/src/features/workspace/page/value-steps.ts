// What is changed on a page beside its text (a property, a tag, its title, its
// picture), as steps of the window's undo. No notice says so, as the field
// shows it; Ctrl+Z takes it back all the same.

import type { NoteFile, NoteMeta, Renamed } from "../../../lib/vault/types";
import { writeProps } from "../../calendar/write";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { readPageMeta, type MetaKey } from "../../pages/page/page-meta";
import { namedByPath } from "../../panel/links/related";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { takeBackRename } from "../placing";
import { tagsBack } from "../tags-back";
import { noteAt } from "../tree";
import { remember, still, undoValues, type Say } from "../undo";
import { flushPath, reloadOpenPage, takeIn } from "./open-page";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const without = (tags: readonly string[], gone: readonly string[]) => tags.filter((tag) => !gone.some((one) => same(one, tag)));

/** What the list says of the page now: what it was, when asked for just before a change. */
export const asItIs = (note: NoteMeta): NoteMeta => noteAt(useWorkspace.getState().notes, note.path) ?? note;

async function put(path: string, values: Record<string, unknown>): Promise<NoteFile | null> {
  const { client, noteChanged, filesChanged } = useWorkspace.getState();
  if (!client) return null;
  const saved = await writeProps(client, path, values);
  noteChanged(saved.meta);
  // A page named by its path has an id now.
  const named = Object.values(values).flatMap((value) => namedByPath(value));
  if (named.length > 0) await filesChanged(named);
  return saved;
}

/** Remembers that properties were set: `before` is the page as it was, `saved` as it is now. */
export function rememberValues(before: NoteMeta, saved: NoteMeta, keys: readonly string[]): void {
  const was = Object.fromEntries(keys.map((key) => [key, before.props[key] ?? null]));
  if (keys.every((key) => JSON.stringify(was[key]) === JSON.stringify(saved.props[key] ?? null))) return;
  remember(`Changed ${keys.join(" and ")} of “${titleOf(saved)}”`, { ...undoValues(saved, was, (values) => put(saved.path, values)), page: saved.id });
}

/** Remembers that tags were put on or taken off. */
export function rememberTags(before: NoteMeta, saved: NoteMeta): void {
  const added = without(saved.tags, before.tags);
  const gone = without(before.tags, saved.tags);
  if (added.length + gone.length === 0) return;
  const set = (on: string[], off: string[], was: readonly string[]) => async () => {
    const { client, noteChanged } = useWorkspace.getState();
    if (!client) return false;
    await flushPath(saved.path);
    // A tag that comes back goes where it stood.
    const [back, moved] = tagsBack(was, noteAt(useWorkspace.getState().notes, saved.path)?.tags ?? [], on);
    const note = await client.setTags(saved.path, back, [...off, ...moved]);
    noteChanged(note.meta);
    takeIn(note);
    return true;
  };
  const has = (on: readonly string[], off: readonly string[]) => () => {
    const now = noteAt(useWorkspace.getState().notes, saved.path);
    return now?.id === saved.id && without(on, now?.tags ?? []).length === 0 && without(off, now?.tags ?? []).length === off.length;
  };
  const tags = (list: readonly string[]) => list.map((tag) => `#${tag}`).join(", ");
  remember(added.length > 0 ? `Added ${tags(added)} to “${titleOf(saved)}”` : `Took ${tags(gone)} off “${titleOf(saved)}”`, {
    run: set(gone, added, before.tags),
    fits: has(added, gone),
    again: set(added, gone, saved.tags),
    fitsAgain: has(gone, added),
    page: saved.id,
  });
}

/** Remembers that the page got another icon or cover in its header; `path` says where it is by the time it is undone. */
export function rememberHeader(key: Exclude<MetaKey, "title">, before: string, after: string, title: string, path: () => string): void {
  if (before === after) return;
  const set = (value: string) => async () => {
    const { client, noteChanged } = useWorkspace.getState();
    if (!client) return false;
    noteChanged((await client.setMeta(path(), key, value || null)).meta);
    reloadOpenPage(path());
    return true;
  };
  const has = (value: string) => async () => {
    // The header writes a moment later than it shows.
    await flushPath(path());
    const text = (await useWorkspace.getState().client?.read(path()))?.text ?? "";
    return readPageMeta(splitFrontmatter(text).prefix)[key] === value;
  };
  remember(`Changed the ${key} of “${title || "Untitled"}”`, { run: set(before), fits: has(after), again: set(after), fitsAgain: has(before), page: noteAt(useWorkspace.getState().notes, path())?.id });
}

/** Remembers that the page was renamed in its own title. */
export function rememberTitle(was: NoteMeta | undefined, renamed: Renamed): void {
  const now = renamed.note.meta;
  // The first title of a new page is part of writing it.
  if (!was || titleOf(was) === "Untitled" || was.title === now.title) return;
  const back = async (say: Say) => {
    if (!(await takeBackRename(renamed, was.path, was.title, say))) return false;
    const moved = useWorkspace.getState().notes.find((n) => (now.id ? n.id === now.id : n.title === was.title));
    if (moved) reloadOpenPage(moved.path);
    return true;
  };
  remember(`Renamed “${was.title}” to “${now.title}”`, { run: back, fits: () => still(now, (n) => n.title), page: now.id });
}
