// Asks for a search from anywhere: everything goes to Search, a tag's cards to
// the Card Library. A Library already open takes the query at once; one about
// to open takes it when it mounts.

import { useEffect, useRef } from "react";

import { searchEverything } from "../search/request";
import { useWorkspace } from "../workspace/store";
import type { Kind } from "./filters";

type Listener = (query: string, kind?: Kind) => void;

let pending: { query: string; kind?: Kind } | null = null;
const listeners = new Set<Listener>();

/** Searches everything for `query` ("" just focuses the field). */
export const searchLibrary = (query = ""): void => searchEverything(query);

/** Opens the Card Library on `query`, among one kind of thing when `kind` names it. */
export function openLibrary(query: string, kind?: Kind): void {
  pending = { query, kind };
  useWorkspace.getState().go({ view: "library" });
  for (const listener of listeners) listener(query, kind);
  if (listeners.size) pending = null;
}

/** Cards with this tag, in the Card Library. */
export const showTag = (tag: string) => openLibrary(`tag:${tag.includes(" ") ? `"${tag}"` : tag}`);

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
