// The notes found for what is typed: asked for after a short pause, again
// when notes change, and never answered by an older question than the last.

import { useCallback, useEffect, useRef, useState } from "react";

import type { Found } from "../../lib/vault/search-types";
import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { usePlaceState } from "../workspace/place-state";
import { useWorkspace } from "../workspace/store";
import { readPassages } from "./passages";

/** Notes asked for at once; "Show more" asks for as many again. */
export const PAGE = 50;
/** How long typing pauses before the search runs. */
const TYPED_MS = 120;
/** After a note changed, the list looks again in its own time. */
const CHANGED_MS = 600;
/** The first pages come with their sentences, if those are quick, so the first screen is drawn once. */
const FIRST = 10;
const FIRST_MS = 150;

export interface Answer {
  /** What was asked. */
  query: string;
  /** What was looked for: the same, or with misspelt words put right. */
  used: string;
  hits: Found[];
  meant: string | null;
  more: boolean;
}

const after = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface FoundState {
  /** The last answer, which may still be for what was typed before. */
  answer: Answer | null;
  error: string | null;
  waiting: boolean;
  showMore(): void;
  retry(): void;
}

export function useFound(client: VaultClient | null, query: string, notes: readonly NoteMeta[]): FoundState {
  // Kept with the place, so that coming back shows the list at once.
  const [answer, setAnswer] = usePlaceState<Answer | null>("answer", null);
  const [asked, setAsked] = usePlaceState("asked", { query, limit: PAGE });
  const [error, setError] = useState<{ query: string; text: string } | null>(null);
  const [tries, setTries] = useState(0);
  const limit = asked.query === query ? asked.limit : PAGE;
  const last = useRef({ query: answer?.query ?? null, limit, tries });

  useEffect(() => {
    if (!client || !query) {
      setAnswer(null);
      last.current = { query: null, limit: PAGE, tries: 0 };
      return;
    }
    let gone = false;
    const again = last.current.query === query && last.current.limit === limit && last.current.tries === tries;
    const ask = async () => {
      try {
        const found = await client.findNotes({ query, limit, recent: useWorkspace.getState().recent });
        const used = found.meant ?? query;
        await Promise.race([Promise.all(found.hits.slice(0, FIRST).map((hit) => readPassages(client, used, hit.path))), after(FIRST_MS)]);
        if (gone) return;
        last.current = { query, limit, tries };
        setAnswer({ query, used, ...found });
        setError(null);
      } catch (err) {
        if (gone) return;
        last.current = { query, limit, tries };
        setError({ query, text: err instanceof Error ? err.message : String(err) });
      }
    };
    const timer = setTimeout(() => void ask(), again ? CHANGED_MS : TYPED_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [client, query, limit, notes, tries, setAnswer]);

  const failed = error?.query === query ? error.text : null;
  return {
    answer: query ? answer : null,
    error: failed,
    waiting: query !== "" && failed === null && answer?.query !== query,
    showMore: useCallback(() => setAsked({ query, limit: limit + PAGE }), [query, limit, setAsked]),
    retry: useCallback(() => {
      setError(null);
      setTries((n) => n + 1);
    }, []),
  };
}
