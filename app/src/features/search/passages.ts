// The sentences found in each page, read when the page's row comes into view
// and kept for the way back to the list, so that it is as high as it was.

import { useCallback, useEffect, useReducer, useRef } from "react";

import type { Found, Passage } from "../../lib/vault/search-types";
import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { PASSAGES } from "./rows";

/** Pages remembered at most, over all searches. */
const MOST = 600;
const read = new WeakMap<VaultClient, Map<string, Passage[]>>();

/** A page that was changed since is read again. */
const keyOf = (query: string, path: string) => `${noteAt(useWorkspace.getState().notes, path)?.modified ?? 0}|${path}|${query}`;

const keptFor = (client: VaultClient): Map<string, Passage[]> => {
  let kept = read.get(client);
  if (!kept) read.set(client, (kept = new Map()));
  return kept;
};

/** Reads one page's sentences, once. A page that cannot be read shows the sentence that came with it. */
export async function readPassages(client: VaultClient, query: string, path: string): Promise<void> {
  const kept = keptFor(client);
  const key = keyOf(query, path);
  if (kept.has(key)) return;
  const found = await client.findPassages(path, query, PASSAGES).catch(() => []);
  kept.set(key, found);
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
}

/** How far below the view a page's sentences are read already, so that rows come in out of sight. */
const AHEAD = "600px";

export interface Passages {
  of(found: Found): readonly Passage[] | null;
  /** For a page's row: reads its sentences once it comes near the view. Returns how to stop. */
  watch(el: Element, path: string): () => void;
  /** Changes whenever more was read. */
  version: number;
}

export function usePassages(client: VaultClient | null, query: string): Passages {
  const [version, more] = useReducer((n: number) => n + 1, 0);
  const latest = useRef({ client, query });
  latest.current = { client, query };
  const paths = useRef(new Map<Element, string>());
  const observer = useRef<IntersectionObserver | null>(null);

  const load = useCallback((path: string) => {
    const { client, query } = latest.current;
    if (!client || !query || keptFor(client).has(keyOf(query, path))) return;
    void readPassages(client, query, path).then(() => latest.current.query === query && more());
  }, []);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && load(paths.current.get(e.target) ?? "")), { rootMargin: `${AHEAD} 0px` });
    observer.current = seen;
    for (const el of paths.current.keys()) seen.observe(el);
    return () => {
      seen.disconnect();
      observer.current = null;
    };
    // Another search: the rows that stay in view are asked about again.
  }, [load, query]);

  const watch = useCallback((el: Element, path: string) => {
    paths.current.set(el, path);
    observer.current?.observe(el);
    return () => {
      paths.current.delete(el);
      observer.current?.unobserve(el);
    };
  }, []);
  const of = useCallback((found: Found) => (client ? (keptFor(client).get(keyOf(query, found.path)) ?? null) : null), [client, query]);
  return { of, watch, version };
}
