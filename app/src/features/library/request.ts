// Asks the Card Library to show a search: Ctrl+Shift+F, a tag in the
// palette or a tag chip anywhere. A Library already open takes the query at
// once; one about to open takes it when it mounts.

import { useEffect, useRef } from "react";

import { useWorkspace } from "../workspace/store";
import type { Kind } from "./filters";

type Listener = (query: string, kind?: Kind) => void;

let pending: { query: string; kind?: Kind } | null = null;
const listeners = new Set<Listener>();

/** Opens the Card Library searching for `query` ("" just focuses the box), among one kind of thing when `kind` names it. */
export function searchLibrary(query = "", kind?: Kind): void {
  pending = { query, kind };
  useWorkspace.getState().go({ view: "library" });
  for (const listener of listeners) listener(query, kind);
  if (listeners.size) pending = null;
}

/** Cards with this tag, in the Card Library. */
export const showTag = (tag: string) => searchLibrary(`tag:${tag.includes(" ") ? `"${tag}"` : tag}`);

/** Lets the Library take requests: the one waiting, then each new one. */
export function useLibraryRequests(onQuery: Listener): void {
  const handler = useRef(onQuery);
  useEffect(() => {
    handler.current = onQuery;
  }, [onQuery]);
  useEffect(() => {
    const listener: Listener = (query, kind) => handler.current(query, kind);
    if (pending !== null) {
      const { query, kind } = pending;
      pending = null;
      // After the first paint, so the box exists to take the focus.
      requestAnimationFrame(() => listener(query, kind));
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}
