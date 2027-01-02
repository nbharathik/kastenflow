// Who is at work in the vault, as the Agents view shows it. It is read only
// while that view shows and the window can be seen: every 3 seconds, and at
// once when files change. A read that says the same as the last one leaves
// every agent the object it was, so nothing is drawn again.

import { useEffect } from "react";
import { create } from "zustand";

import { keepSame } from "../../lib/keep-same";
import { startInterval } from "../../lib/use-interval";
import type { AgentNow, AgentsNow, VaultClient } from "../../lib/vault/types";
import { startOfToday } from "../home/agents-today";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";

export const POLL_MS = 3000;
const MINUTE = 60_000;

interface AgentsNowState {
  /** Null until the first read. */
  now: AgentsNow | null;
  /** Why the last read failed, if it did; what was read before it stays. */
  error: string | null;
  refresh(): Promise<void>;
  /** Runs one change a person asked for and reads again; false when it failed, which a toast says. */
  change(run: (client: VaultClient) => Promise<unknown>): Promise<boolean>;
}

/** `next` with every agent that did not change kept as the object it was. */
export function settle(old: AgentsNow | null, next: AgentsNow): AgentsNow {
  const had = new Map(old?.agents.map((a) => [a.key, a]));
  const agents = next.agents.map((agent) => {
    // A connection's sign of life moves with every beat; by the minute is as exact as it is shown.
    const calm: AgentNow = agent.state === "idle" ? agent : { ...agent, lastSeen: agent.lastSeen - (agent.lastSeen % MINUTE) };
    return keepSame(had.get(agent.key) ?? calm, calm);
  });
  const together = keepSame(old?.together ?? next.together, next.together);
  const same = old !== null && together === old.together && agents.length === old.agents.length && agents.every((a, i) => a === old.agents[i]);
  return same ? old : { agents, together };
}

/** Reads started; only the latest one's answer counts. */
let reads = 0;
/** The vault the answer is about: another one starts empty. */
let about: VaultClient | null = null;

export const useAgentsNow = create<AgentsNowState>()((set, get) => ({
  now: null,
  error: null,

  async refresh() {
    const read = ++reads;
    const client = useWorkspace.getState().client;
    if (client !== about) {
      about = client;
      set({ now: null, error: null });
    }
    if (!client) return;
    try {
      const found = await client.agentsNow(startOfToday());
      if (read === reads) set((s) => ({ now: settle(s.now, found), error: null }));
    } catch (err) {
      if (read === reads) set({ error: message(err) });
    }
  },

  async change(run) {
    const client = useWorkspace.getState().client;
    if (!client) return false;
    let done = true;
    try {
      await run(client);
    } catch (err) {
      done = false;
      useWorkspace.getState().toast(message(err), "failed");
    }
    await get().refresh();
    return done;
  },
}));

/** Reads now, then on the beat and as files change, until the returned function is called. */
export function watchAgents(client: VaultClient): () => void {
  let live = true;
  let busy = false;
  let again = false;
  // One read at a time: a burst of file changes asks for one more after it, not for one each.
  const read = () => {
    if (!live) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    void useAgentsNow
      .getState()
      .refresh()
      .finally(() => {
        busy = false;
        if (!again) return;
        again = false;
        read();
      });
  };
  const onFiles = () => {
    if (document.visibilityState !== "hidden") read();
  };
  const stop = startInterval(read, POLL_MS);
  const unwatch = client.watch?.({ changed: onFiles, committed: onFiles, error() {} });
  read();
  return () => {
    live = false;
    stop();
    unwatch?.();
  };
}

/** The one watch that the view and the panel at the side share while both show. */
let watch: { client: VaultClient; users: number; stop: () => void } | null = null;

/** Keeps `useAgentsNow` fresh while the calling view shows. */
export function useAgentsWatch(): void {
  const client = useWorkspace((s) => s.client);
  useEffect(() => {
    if (!client) return;
    if (watch?.client !== client) watch = { client, users: 0, stop: watchAgents(client) };
    const mine = watch;
    mine.users += 1;
    return () => {
      mine.users -= 1;
      if (mine.users > 0) return;
      mine.stop();
      if (watch === mine) watch = null;
    };
  }, [client]);
}
