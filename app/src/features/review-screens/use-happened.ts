// What happened in the days of a review, asked from the vault once the review
// opens and again a quiet moment after something changed. The last answer
// stays in sight while the next one is read, also after a look elsewhere.

import { useCallback, useEffect, useRef, useState } from "react";

import type { Happened, VaultClient } from "../../lib/vault/types";
import { useStamp } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";

/** How long a change waits for more changes: writing goes on, the review is only looked at. */
const SETTLE_MS = 800;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface HappenedRead {
  /** The last answer; null until the first. */
  happened: Happened | null;
  /** Nothing to show yet, and an answer is on its way. */
  loading: boolean;
  /** Why the last read failed; cleared by the next one that works. */
  error: string | null;
  /** The vault can say what happened. An older one cannot, and the review shows what it knows without it. */
  able: boolean;
  retry(): void;
}

/** The last answers, by what was asked, for as long as the vault is open. */
const answers = new WeakMap<VaultClient, Map<string, Happened>>();

const askOf = (since: string, project: string | undefined, day: string) => `${since}\n${project ?? ""}\n${day}`;

/** `day` is today: another day asks again. */
export function useHappened({ since, project, day }: { since: string; project?: string; day: string }): HappenedRead {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const stamp = useStamp("notes", "boards", "decks");
  const ask = askOf(since, project, day);
  const able = typeof client?.happened === "function";
  const [read, setRead] = useState<{ ask: string; happened: Happened | null; error: string | null }>({ ask, happened: null, error: null });
  const [tries, setTries] = useState(0);
  /** What the last answer was for, so that a review shown again asks only when something changed. */
  const answered = useRef<readonly unknown[]>([]);

  useEffect(() => {
    if (!client || !able) return;
    const want = [client, ask, notes, stamp, tries];
    const had = answered.current;
    if (want.every((part, i) => part === had[i])) return;
    let live = true;
    const load = () =>
      // A call that throws at once is a failed read like any other.
      void Promise.resolve()
        .then(() => client.happened({ since, project: project ?? null }))
        .then(
          (happened) => {
            if (!live) return;
            answered.current = want;
            const kept = answers.get(client) ?? new Map<string, Happened>();
            answers.set(client, kept.set(ask, happened));
            // The same days asked for by their first one.
            kept.set(askOf(happened.from, project, day), happened);
            setRead({ ask, happened, error: null });
          },
          (err: unknown) => live && setRead((r) => ({ ask, happened: r.ask === ask ? r.happened : null, error: message(err) })),
        );
    // At once for something new to ask, after a pause while things are being written.
    const again = had[0] === client && had[1] === ask && had[4] === tries;
    const timer = again ? setTimeout(load, SETTLE_MS) : undefined;
    if (!again) load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, able, ask, since, project, day, notes, stamp, tries]);

  const mine = read.ask === ask ? read : null;
  const happened = mine?.happened ?? (client && answers.get(client)?.get(ask)) ?? null;
  const error = mine?.error ?? null;
  const retry = useCallback(() => setTries((n) => n + 1), []);
  return { happened, error, able, loading: able && !happened && !error, retry };
}
