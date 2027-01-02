// The page a database, a whiteboard or a diagram stands in as a block: the way at the top (path.tsx) leads back to it. Which
// pages those are comes from the vault's own links, so it holds after a restart and after a rename.

import { useEffect, useState } from "react";

import { schemaOf } from "../features/panel/properties/schemas";
import { useTags } from "../features/tags/store";
import { useStamp } from "../features/workspace/revision";
import { useWorkspace } from "../features/workspace/store";
import type { Place, Step } from "../features/workspace/tabs";
import { noteAt } from "../features/workspace/tree";
import type { NoteMeta, VaultClient } from "../lib/vault/types";

/** What was found last, for the way to stand there at once when the same thing is opened again. */
const found = new WeakMap<VaultClient, Map<string, readonly string[]>>();
const NONE: readonly string[] = [];

/** The pages with a link to the file, or with it as a block. */
function usePagesWith(file: string | null): readonly string[] {
  const client = useWorkspace((s) => s.client);
  const stamp = useStamp("notes");
  const [, drawn] = useState(0);
  useEffect(() => {
    if (!client || !file) return;
    let live = true;
    client.backlinks(file).then(
      (links) => {
        const of = found.get(client) ?? new Map<string, readonly string[]>();
        found.set(client, of);
        const paths = links.map((link) => link.path);
        if (of.get(file)?.join("\n") === paths.join("\n")) return;
        of.set(file, paths);
        if (live) drawn((n) => n + 1);
      },
      // The view it is found in stands there instead.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client, file, stamp]);
  return (client && file && found.get(client)?.get(file)) || NONE;
}

/** Of the pages that hold it, the one the tab came from last. A thing with no place of its own belongs to the oldest of them: there it was made. */
export function chosen(pages: readonly NoteMeta[], back: readonly Step[], placeless: boolean): NoteMeta | undefined {
  const from = back.findLast((step) => pages.some((page) => page.path === step.path));
  if (from) return pages.find((page) => page.path === from.path);
  const age = (page: NoteMeta) => `${page.created ?? "9"} ${page.path}`;
  return placeless ? [...pages].sort((a, b) => (age(a) < age(b) ? -1 : 1))[0] : undefined;
}

/** The page that `place` is seen in, for what is no page itself. `back` is the way its tab came. */
export function useHeldIn({ view, path }: Place, back: readonly Step[]): NoteMeta | undefined {
  const notes = useWorkspace((s) => s.notes);
  const database = view === "tags" && path ? path.slice(1) : null;
  const schema = useTags((s) => (database === null ? null : (schemaOf(s.schemas ?? [], database) ?? null)));
  const pages = usePagesWith(database === null ? (view === "boards" || view === "plugin:diagrams" ? (path ?? null) : null) : (schema?.path ?? null));
  return chosen(pages.flatMap((at) => noteAt(notes, at) ?? []), back, database !== null);
}
