// Agent settings at the side: the rule for all agents, one for each name, one
// for each project; it stays until it is closed and gives the focus back.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentsNow } from "../../../lib/vault/types";
import { usePeek } from "../../peek/store";
import { useProjectSide } from "../../projects/panel/side";
import { AgentBadge } from "../../review/ui";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { useAgentsNow } from "../now";
import { useAgentMode } from "../store";
import { someAgent } from "../view/test-agent";
import AgentPanel from "./AgentPanel";
import { openAgentSettings, useAgentPanel } from "./state";
import { byName } from "./YourAgents";

let vault: MemoryVault;
let found: AgentsNow;

const panel = () => screen.queryByRole("complementary", { name: "Agent settings" });

beforeEach(async () => {
  localStorage.clear();
  usePeek.getState().close();
  useProjectSide.getState().close();
  useAgentPanel.setState({ open: false, client: null });
  useAgentMode.setState({ view: null, box: "hour", error: null });
  useAgentsNow.setState({ now: null, error: null });
  vault = new MemoryVault({ "projects/thesis/_project.md": "---\ntitle: Thesis\ntype: project\n---\n" });
  found = { agents: [someAgent({ key: "a", state: "working", doing: { words: "Changing “Plan”", path: null, at: 1 } }), someAgent({ key: "b", client: "codex", session: "S2", state: "idle" })], together: [] };
  vi.spyOn(vault, "agentsNow").mockImplementation(async () => found);
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = async (client?: string) => {
  render(
    <div data-peek-room>
      <AgentBadge client="codex" />
      <AgentPanel />
    </div>,
  );
  if (client === undefined) await act(async () => openAgentSettings());
  return panel()!;
};

describe("the agent settings at the side", () => {
  it("open with a press on an agent's badge, and that agent stands first", async () => {
    await open("none");
    const badge = screen.getByRole("button", { name: "codex: agent settings" });
    badge.focus();
    await act(async () => fireEvent.click(badge));
    const rows = within(panel()!).getAllByRole("combobox", { name: /^What .* may do$/ });
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["What Codex may do", "What Claude Code may do"]);
    // The panel has the focus, not a choice that an arrow key would change; closing gives it back.
    expect(document.activeElement).toBe(panel());
    await act(async () => fireEvent.click(within(panel()!).getByRole("button", { name: "Close agent settings" })));
    expect(useAgentPanel.getState().open).toBe(false);
    expect(document.activeElement).toBe(badge);
  });

  it("set the rule for all agents, and for how long it is Auto", async () => {
    const side = await open();
    expect(within(side).queryByRole("radiogroup", { name: "For" })).toBeNull();
    await act(async () => fireEvent.click(within(side).getByRole("radio", { name: "Auto" })));
    expect((await vault.agentPolicy()).active).toBe("autonomous");
    const time = within(side).getByRole("radiogroup", { name: "For" });
    await act(async () => fireEvent.click(within(time).getByRole("radio", { name: "Until I turn it off" })));
    expect(await vault.agentPolicy()).toMatchObject({ mode: "autonomous", until: null });
    await act(async () => fireEvent.click(within(side).getByRole("radio", { name: "Ask first" })));
    expect((await vault.agentPolicy()).active).toBe("review");
    expect(within(side).queryByRole("radiogroup", { name: "For" })).toBeNull();
  });

  it("hold one agent back by its name, and stop trusting its sessions", async () => {
    found = { agents: [someAgent({ key: "a", trustedUntil: Date.now() + 3_600_000 }), someAgent({ key: "b", client: "Claude-Code", session: "S2" })], together: [] };
    const own = vi.spyOn(vault, "setAgentOwnMode").mockResolvedValue(undefined);
    const untrust = vi.spyOn(vault, "untrustSession").mockResolvedValue(undefined);
    const side = await open();
    // Two sessions of one name are one row.
    const may = within(side).getByRole("combobox", { name: "What Claude Code may do" });
    await act(async () => fireEvent.change(may, { target: { value: "ask" } }));
    expect(own).toHaveBeenCalledWith("claude-code", "review");
    await act(async () => fireEvent.click(within(side).getByRole("button", { name: "Stop trusting Claude Code" })));
    expect(untrust.mock.calls).toEqual([["S1"]]);
  });

  it("give a project a rule of its own, under a heading that is folded at first", async () => {
    const side = await open();
    const heading = await within(side).findByRole("button", { name: /^Projects/ });
    expect(heading.getAttribute("aria-expanded")).toBe("false");
    await act(async () => fireEvent.click(heading));
    await act(async () => fireEvent.change(within(side).getByRole("combobox", { name: "Agents in Thesis" }), { target: { value: "review" } }));
    expect((await vault.agentPolicy()).projects).toEqual({ thesis: "review" });
  });

  it("close with Escape, and for a page opened in the same place, as they take the place of one", async () => {
    usePeek.getState().open("library/plan.md", "side");
    await open();
    expect(usePeek.getState().peek).toBeNull();
    act(() => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(useAgentPanel.getState().open).toBe(false);
    act(() => openAgentSettings());
    act(() => usePeek.getState().open("library/plan.md", "center"));
    expect(useAgentPanel.getState().open).toBe(true);
    act(() => usePeek.getState().open("library/plan.md", "side"));
    expect(useAgentPanel.getState().open).toBe(false);
  });
});

describe("the agents by name", () => {
  it("join the sessions of one name, and put the one asked for first even when it is not at work", () => {
    const agents = [someAgent({ client: "claude-code", session: "S1" }), someAgent({ client: "codex", session: "S2" }), someAgent({ client: "Claude-Code ", session: "S3" })];
    expect(byName(agents, null).map(({ agent }) => agent.session)).toEqual(["S1", "S2"]);
    expect(byName(agents, "codex").map(({ agent }) => agent.client)).toEqual(["codex", "claude-code"]);
    expect(byName(agents, "gemini").map(({ agent }) => [agent.client, agent.access])[0]).toEqual(["gemini", "on"]);
  });

  it("know which sessions are trusted now", () => {
    const now = 10_000;
    const agents = [someAgent({ session: "S1", trustedUntil: now + 5 }), someAgent({ session: "S2", trustedUntil: now - 5 }), someAgent({ session: "S3", trustedUntil: now + 9 })];
    expect(byName(agents, null, now)[0]!.trusted).toEqual([{ session: "S1", until: now + 5 }, { session: "S3", until: now + 9 }]);
  });
});
