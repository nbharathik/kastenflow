// The text of an item, and the notes most like it, are read before it is its
// turn, so that the next item is there in the moment the last one is done.

import { useEffect, useMemo, useState } from "react";

import type { NoteMeta, RelatedNote, VaultClient } from "../../lib/vault/types";
import { useBoards } from "../boards/store";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { useWorkspace } from "../workspace/store";
import { suggestHome, type Home } from "./suggest";

/** Items kept ready. */
const MOST = 40;
/** So many after the one on show are read ahead. */
const AHEAD = 4;
/** The likes of an item that take longer than this are done without: the places come from its words alone. */
const PATIENCE_MS = 400;
const LIKES = 8;

export interface Read {
  /** Null when it could not be read. */
  text: string | null;
  similar: readonly RelatedNote[];
}

/** Read from one vault, the last used at the end. */
interface Shelf {
  ready: Map<string, Read>;
  under: Map<string, Promise<void>>;
}
const shelves = new WeakMap<VaultClient, Shelf>();
const shelfOf = (client: VaultClient): Shelf => {
  let shelf = shelves.get(client);
  if (!shelf) shelves.set(client, (shelf = { ready: new Map(), under: new Map() }));
  return shelf;
};
const keyOf = (note: Pick<NoteMeta, "path" | "modified">) => `${note.path}|${note.modified}`;

function read(client: VaultClient, note: NoteMeta): Promise<void> {
  const { ready, under } = shelfOf(client);
  const key = keyOf(note);
  if (ready.has(key)) return Promise.resolve();
  const running = under.get(key);
  if (running) return running;
  const patience = new Promise<RelatedNote[]>((done) => setTimeout(() => done([]), PATIENCE_MS));
  const text = client.read(note.path).then(
    (file) => splitFrontmatter(file.text).body.trim(),
    () => null,
  );
  const similar = Promise.race([client.related(note.path, LIKES).catch(() => []), patience]);
  const mine = Promise.all([text, similar]).then(([text, similar]) => {
    under.delete(key);
    ready.set(key, { text, similar });
    if (ready.size > MOST) ready.delete(ready.keys().next().value!);
  });
  under.set(key, mine);
  return mine;
}

/** The text of `item` and its likes; null until they are there. What was read last of the same item stays while it is read again. The items in `next` are read after it. */
export function useRead(item: NoteMeta | undefined, next: readonly NoteMeta[]): Read | null {
  const client = useWorkspace((s) => s.client);
  const [last, setLast] = useState<{ path: string; read: Read } | null>(null);
  const now = client && item ? (shelfOf(client).ready.get(keyOf(item)) ?? null) : null;
  // Drawn at once where it is ready; kept for the time it is read again.
  if (now && item && last?.read !== now) setLast({ path: item.path, read: now });

  useEffect(() => {
    if (!client || !item) return;
    let live = true;
    void read(client, item).then(() => {
      if (!live) return;
      const found = shelfOf(client).ready.get(keyOf(item));
      if (found) setLast({ path: item.path, read: found });
      for (const other of next.slice(0, AHEAD)) void read(client, other);
    });
    return () => {
      live = false;
    };
  }, [client, item, next]);
  return now ?? (item && last?.path === item.path ? last.read : null);
}

/** Where the item probably belongs, once it has been read. It stays as it is while the item is on show: a key under a finger never changes what it means. */
export function useHome(item: NoteMeta | undefined, found: Read | null): Home | null {
  const boards = useBoards((s) => s.list);
  const [home, setHome] = useState<{ path: string; home: Home } | null>(null);
  const shown = home && home.path === item?.path ? home.home : null;
  const next = useMemo(
    () => (item && found && !shown ? suggestHome(item, found.similar, useWorkspace.getState().notes, { text: found.text ?? item.excerpt, boards }) : null),
    [item, found, shown, boards],
  );
  if (item && next) setHome({ path: item.path, home: next });
  return shown ?? next;
}
