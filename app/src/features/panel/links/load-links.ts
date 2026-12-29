// Reads what a page's list of links shows. The panel reads it before it draws
// and the group right after, so what was read is kept: the page's own links
// until it is saved, the rest until another note or a whiteboard changes.

import { create } from "zustand";

import type { NoteMeta, RelatedNote, VaultClient } from "../../../lib/vault/types";
import { useBoards } from "../../boards/store";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { placeOf } from "../../workspace/links";
import { useWorkspace } from "../../workspace/store";
import { schemasFor } from "../properties/schemas";
import type { LinkLists } from "./link-rows";
import { linksOut } from "./links-out";
import { relatedFrom } from "./related";

/** Counts the times links were changed here, to read them again at once. */
export const useLinkEdits = create<{ edits: number }>()(() => ({ edits: 0 }));
export const linksChanged = (): void => useLinkEdits.setState((s) => ({ edits: s.edits + 1 }));

/** Changes when any other note changes, so the lists are fetched again then,
 * not on every save of this one. */
export function othersStamp(notes: readonly NoteMeta[], path: string): string {
  let count = 0;
  let latest = 0;
  for (const n of notes) {
    if (n.path === path) continue;
    count++;
    if (n.modified > latest) latest = n.modified;
  }
  return `${count}:${latest}`;
}

/** A new number for each new list of boards, which comes whenever a board file changes. */
const boardLists = new WeakMap<object, number>();
let boardCount = 0;
function boardsStamp(): number {
  const { list } = useBoards.getState();
  let stamp = boardLists.get(list);
  if (stamp === undefined) boardLists.set(list, (stamp = ++boardCount));
  return stamp;
}

const now = () => `${useLinkEdits.getState().edits}`;
const others = (note: NoteMeta) => [note.title, note.id, othersStamp(useWorkspace.getState().notes, note.path), boardsStamp(), now()].join("\n");
const whole = (note: NoteMeta) => `${others(note)}\n${note.modified}`;

interface Kept<T> {
  stamp: string;
  wait: Promise<T>;
  /** What came of it, once it has. */
  value?: T;
}

/** What was read last for a few pages, by vault, page and part. */
const kept = new WeakMap<VaultClient, Map<string, Kept<unknown>>>();
const MOST = 24;

function once<T>(client: VaultClient, key: string, stamp: string, read: () => Promise<T>): Promise<T> {
  let pages = kept.get(client);
  if (!pages) kept.set(client, (pages = new Map()));
  const was = pages.get(key) as Kept<T> | undefined;
  if (was?.stamp === stamp) return was.wait;
  const next: Kept<T> = { stamp, wait: read() };
  pages.delete(key);
  pages.set(key, next);
  if (pages.size > MOST) pages.delete(pages.keys().next().value!);
  next.wait.then(
    (value) => (next.value = value),
    // Said by who asked; the next one tries again.
    () => pages.get(key) === next && pages.delete(key),
  );
  return next.wait;
}

function peek<T>(client: VaultClient, key: string, stamp: string): T | null {
  const was = kept.get(client)?.get(key) as Kept<T> | undefined;
  return was?.stamp === stamp ? (was.value ?? null) : null;
}

/** Everything that hangs together with `note`, but for similar notes. */
export const loadLinks = (client: VaultClient, note: NoteMeta): Promise<LinkLists> =>
  once(client, `all:${note.path}`, whole(note), async () => {
    const rest = once(client, `others:${note.path}`, others(note), async () => {
      const [backlinks, mentions, boards] = await Promise.all([
        client.backlinks(note.path),
        client.mentions(note.title, note.path),
        // The pages are the list's main part: they show without the boards.
        client.boardsWith(note.path).catch(() => []),
      ]);
      return { backlinks: backlinks.filter((b) => b.path !== note.path), mentions, boards };
    });
    // A page that cannot be read says so in its own place; here only its own links are missing.
    const own = client.read(note.path).then(
      (file) => splitFrontmatter(file.text).body,
      () => "",
    );
    const [lists, body, schemas] = await Promise.all([rest, own, schemasFor(client, note.path)]);
    const { notes } = useWorkspace.getState();
    return { ...lists, out: linksOut(body, notes, placeOf(note)), related: relatedFrom(notes, note, schemas) };
  });

/** What `loadLinks` would give, when it is there already. */
export const linksNow = (client: VaultClient, note: NoteMeta): LinkLists | null => peek(client, `all:${note.path}`, whole(note));

/** How many similar notes are asked for. */
const SIMILAR = 8;

/** Notes about the same things, linked or not: the slowest to find. */
export const loadSimilar = (client: VaultClient, note: NoteMeta): Promise<RelatedNote[]> => once(client, `similar:${note.path}`, others(note), () => client.related(note.path, SIMILAR));
export const similarNow = (client: VaultClient, note: NoteMeta): RelatedNote[] | null => peek(client, `similar:${note.path}`, others(note));

/** Draws again when any of it may be out of date. */
export function useLinksStamp(note: NoteMeta): { whole: string; others: string } {
  useWorkspace((s) => othersStamp(s.notes, note.path));
  useBoards((s) => s.list);
  useLinkEdits((s) => s.edits);
  return { whole: whole(note), others: others(note) };
}

/** Whether a page has any link at all, for a panel that leaves out what is empty. */
export const anyLinks = (lists: LinkLists): boolean => Object.values(lists).some((list: readonly unknown[]) => list.length > 0);
