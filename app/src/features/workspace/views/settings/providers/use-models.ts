// The models a provider lists. They are asked for by themselves once there is
// something to ask with (a pasted key, a server on this computer), after a
// short rest and never for each key pressed, or when the person asks. A list
// belongs to the address and key it was asked with, and is forgotten with them.

import { useEffect, useRef, useState } from "react";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface Models {
  models: string[] | null;
  /** Why they could not be listed. */
  error: string | null;
  loading: boolean;
  /** Asks now; whether they came. */
  ask(): Promise<boolean>;
  /** Asks now, unless this address and key were already asked. */
  askOnce(): void;
}

interface Options {
  /** What the list depends on. It may hold the typed key, so it is never shown or kept. */
  source: string;
  /** How long to wait before asking by itself; null leaves it to the person. */
  auto?: number | null;
  /** A source that needs no asking by itself: what was already saved. */
  settled?: string | null;
  /** Asks the provider for its models; rejects with why not. */
  list(): Promise<string[]>;
}

export function useModels({ source, auto = null, settled = null, list }: Options): Models {
  const [found, setFound] = useState<{ source: string; models: string[] } | null>(null);
  const [failed, setFailed] = useState<{ source: string; text: string } | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const asked = useRef(settled);
  const turn = useRef(0);

  const ask = async () => {
    const mine = ++turn.current;
    asked.current = source;
    setLoading(source);
    setFailed(null);
    try {
      const models = await list();
      // A later ask has taken over: its answer counts, not this one.
      if (mine !== turn.current) return false;
      setFound({ source, models });
      return true;
    } catch (err) {
      if (mine === turn.current) setFailed({ source, text: message(err) });
      return false;
    } finally {
      if (mine === turn.current) setLoading(null);
    }
  };

  const latest = useRef(ask);
  latest.current = ask;
  useEffect(() => {
    if (auto === null || asked.current === source) return;
    const timer = setTimeout(() => {
      // Leaving the field may have asked already.
      if (asked.current !== source) void latest.current();
    }, auto);
    return () => clearTimeout(timer);
  }, [source, auto]);

  return {
    models: found?.source === source ? found.models : null,
    error: failed?.source === source ? failed.text : null,
    loading: loading === source,
    ask,
    askOnce: () => {
      if (asked.current !== source) void ask();
    },
  };
}
