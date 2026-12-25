// A session a person trusts for an hour, wherever one is shown: until when,
// and the way to stop. The core keeps the trust, so the mark is there after a
// reload; it goes by itself the moment the time has passed.

import { useCallback, useEffect, useState } from "react";

import { onWake } from "../../lib/wake";
import { useWorkspace } from "../workspace/store";
import { clock } from "./group";
import { message, useReview } from "./store";
import { Pill } from "./ui";

/** The longest wait before the clock is looked at again: a timer cannot be set for more than some weeks. */
const LOOK_MS = 3_600_000;

/** `until` while it lies ahead, and null from the moment it has passed. */
export function useStillTrusted(until: number | null | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // Once it has passed there is nothing left to wait for.
    if (!until || until <= now) return;
    const look = () => setNow(Date.now());
    const timer = setTimeout(look, Math.min(Math.max(until - Date.now(), 0), LOOK_MS));
    const stopWake = onWake(look);
    return () => {
      clearTimeout(timer);
      stopWake();
    };
  }, [until, now]);
  return until && until > now ? until : null;
}

export const trustedWords = (until: number) => `Trusted until ${clock(until)}`;

/** "Trusted until 14:32", for as long as that is so (`until` from `useStillTrusted`). */
export function TrustedMark({ until }: { until: number | null }) {
  return until ? <Pill title="Its soft limits are lifted until then. The refusals still apply.">{trustedWords(until)}</Pill> : null;
}

/** Holds a session to its limits again, and says so. */
export async function stopTrusting(session: { id: string; client: string }): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    await client.untrustSession(session.id);
    toast(`Stopped trusting this ${session.client} session: its soft limits hold again`);
  } catch (err) {
    toast(`Could not stop trusting it: ${message(err)}`, "failed");
  }
  void useReview.getState().refresh();
}

const NONE: Record<string, number> = {};

/** The sessions trusted now, for the views that do not read the list of
 * sessions. Read when the view opens and when the window comes back, since
 * trust can also change on the command line. */
export function useTrustedSessions(): { trusted: Record<string, number>; reload(): Promise<void> } {
  const client = useWorkspace((s) => s.client);
  const [found, setFound] = useState({ client, trusted: NONE });
  const reload = useCallback(async () => {
    if (!client) return;
    try {
      const trusted = await client.trustedSessions();
      setFound({ client, trusted });
    } catch {
      // Not known: what was last read stays, and the next look tries again.
    }
  }, [client]);
  useEffect(() => {
    const look = () => void reload();
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [reload]);
  return { trusted: found.client === client ? found.trusted : NONE, reload };
}
