// Notes near what was typed by meaning, asked for by a button when the words
// themselves found nothing.

import { useEffect, useState } from "react";

import type { Found } from "../../lib/vault/search-types";
import { meaningApi } from "../meaning/client";
import { usePlaceState } from "../workspace/place-state";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";

const MOST = 20;

/** `hits` for this very query, once they were asked for; `ask` is null where there is no search by meaning. */
export function useMeaning(query: string, words: string): { hits: Found[] | null; ask: (() => void) | null } {
  const [found, setFound] = usePlaceState<{ query: string; hits: Found[] } | null>("meaning", null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!meaningApi.available()) return;
    let gone = false;
    meaningApi.status().then(
      (status) => !gone && setReady(status.model !== null && status.done > 0),
      // Without an answer the button stays away; the search by words is whole without it.
      () => {},
    );
    return () => {
      gone = true;
    };
  }, []);
  const ask = () =>
    void meaningApi.search(words, MOST).then(
      (notes) => {
        const list = useWorkspace.getState().notes;
        setFound({ query, hits: notes.map((n) => ({ path: n.path, title: n.title, icon: n.icon, kind: noteAt(list, n.path)?.kind ?? "page", project: null, snippet: n.excerpt, titleMarks: [], snippetMarks: [], heading: null, near: false })) });
      },
      (err: unknown) => useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed"),
    );
  return { hits: found?.query === query ? found.hits : null, ask: ready && words ? ask : null };
}
