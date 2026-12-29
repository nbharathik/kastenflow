import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentNow, AgentsNow, VaultClient, VaultEvents } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { POLL_MS, settle, useAgentsNow, watchAgents } from "./now";
import { someAgent } from "./view/test-agent";

const answer = (...agents: AgentNow[]): AgentsNow => ({ agents, together: [] });

describe("settling a read", () => {
  it("keeps the whole answer when only signs of life moved", () => {
    const old = settle(null, answer(someAgent({ state: "connected", lastSeen: 600_100 })));
    expect(settle(old, answer(someAgent({ state: "connected", lastSeen: 603_100 })))).toBe(old);
  });

  it("keeps the agents that did not change", () => {
    const still = someAgent({ key: "b" });
    const old = settle(null, answer(someAgent({ key: "a" }), still));
    const next = settle(old, answer(someAgent({ key: "a", changes: 9 }), { ...still }));
    expect(next).not.toBe(old);
    expect(next.agents[0]!.changes).toBe(9);
    expect(next.agents[1]).toBe(old.agents[1]);
  });
});

describe("watching", () => {
  let events: VaultEvents;
  const unwatch = vi.fn();
  const agentsNow = vi.fn(async () => answer(someAgent({})));
  const client = { agentsNow, watch: (e: VaultEvents) => ((events = e), unwatch) } as unknown as VaultClient;

  beforeEach(() => {
    vi.useFakeTimers();
    agentsNow.mockClear();
    unwatch.mockClear();
    useWorkspace.setState({ client, toasts: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    useWorkspace.setState({ client: null });
  });

  it("reads at once, on the beat and as files change, and stops", async () => {
    const stop = watchAgents(client);
    await vi.advanceTimersByTimeAsync(0);
    expect(agentsNow).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(agentsNow).toHaveBeenCalledTimes(2);
    // A burst is read once now and once after.
    for (let i = 0; i < 5; i += 1) events.changed([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(agentsNow).toHaveBeenCalledTimes(4);
    stop();
    expect(unwatch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5 * POLL_MS);
    expect(agentsNow).toHaveBeenCalledTimes(4);
  });

  it("keeps what it knew when a read fails, and says why", async () => {
    await useAgentsNow.getState().refresh();
    const before = useAgentsNow.getState().now;
    agentsNow.mockRejectedValueOnce(new Error("the disk is away"));
    await useAgentsNow.getState().refresh();
    expect(useAgentsNow.getState()).toMatchObject({ now: before, error: "the disk is away" });
  });

  it("says when a change could not be made", async () => {
    expect(await useAgentsNow.getState().change(() => Promise.reject(new Error("no")))).toBe(false);
    expect(useWorkspace.getState().toasts).toHaveLength(1);
  });
});
