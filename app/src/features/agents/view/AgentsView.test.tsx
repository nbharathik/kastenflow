import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentNow, AgentsNow, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { useAgentsNow } from "../now";
import { useAgentPanel } from "../panel/state";
import { showAgent } from "../show";
import AgentsView from "./AgentsView";
import { someAgent } from "./test-agent";

vi.mock("../story/SessionStory", () => ({ SessionStory: ({ session }: { session: string }) => <p>The story of {session}</p> }));

let found: AgentsNow;
const calls = {
  setAgentAccess: vi.fn(async (_client: string, access: AgentNow["access"]) => {
    found = { ...found, agents: found.agents.map((a) => ({ ...a, access })) };
  }),
  setAgentOwnMode: vi.fn(async () => {}),
  untrustSession: vi.fn(async () => {}),
  testAgentServer: vi.fn(async () => ({ ok: true, tools: 40, message: "" })),
};
const policy = { mode: "balanced", until: null, projects: {}, active: "balanced", autonomousProjects: [] };
const client = { ...calls, agentsNow: async () => found, proposals: async () => [], agentPolicy: async () => policy, automations: async () => [], onAutomationsChanged: () => () => {} } as unknown as VaultClient;

beforeEach(() => {
  Object.values(calls).forEach((call) => call.mockClear());
  useWorkspace.setState({ client, notes: [], toasts: [] });
  useAgentsNow.setState({ now: null, error: null });
  found = {
    agents: [someAgent({ key: "a", state: "working", doing: { words: "Changing “Plan”", path: "library/plan.md", at: 1 }, trustedUntil: Date.now() + 3_600_000 }), someAgent({ key: "b", client: "codex", session: "S2", state: "idle" })],
    together: [{ path: "library/plan.md", clients: ["claude-code", "codex"] }],
  };
});
afterEach(() => {
  cleanup();
  useWorkspace.setState({ client: null });
});

const open = async () => {
  render(<AgentsView />);
  return screen.findByRole("grid", { name: "Agents" });
};

describe("the Agents view", () => {
  it("says who does what, and who shares a page", async () => {
    const list = await open();
    expect(screen.getByText("One agent is working.")).toBeTruthy();
    expect(within(list).getByText("Changing “Plan”")).toBeTruthy();
    expect(screen.getByText(/Claude Code and Codex are both on/)).toBeTruthy();
    expect(within(list).getAllByRole("rowgroup").map((g) => g.getAttribute("aria-label"))).toEqual(["Now", "Earlier today"]);
  });

  it("opens an agent with the keyboard, and turns it off and on by its own name", async () => {
    const list = await open();
    list.focus();
    fireEvent.keyDown(list, { key: "Enter" });
    const detail = await screen.findByRole("region", { name: "Claude Code" });
    expect(await within(detail).findByText("The story of S1")).toBeTruthy();
    expect(within(detail).getByText(/goes by the name an agent gives itself/)).toBeTruthy();
    const may = within(detail).getByRole("combobox", { name: "What Claude Code may do" }) as HTMLSelectElement;
    expect(may.value).toBe("all");
    await act(async () => fireEvent.change(may, { target: { value: "off" } }));
    expect(calls.setAgentAccess).toHaveBeenLastCalledWith("claude-code", "off");
    expect(may.value).toBe("off");
    await act(async () => fireEvent.change(may, { target: { value: "all" } }));
    expect(calls.setAgentAccess).toHaveBeenLastCalledWith("claude-code", "on");
  });

  it("stops trusting, and lets one agent always ask first", async () => {
    await open();
    act(() => showAgent("S1"));
    const detail = await screen.findByRole("region", { name: "Claude Code" });
    await act(async () => fireEvent.click(within(detail).getByRole("button", { name: "Stop trusting" })));
    expect(calls.untrustSession).toHaveBeenCalledWith("S1");
    await act(async () => fireEvent.change(within(detail).getByRole("combobox", { name: "What Claude Code may do" }), { target: { value: "ask" } }));
    expect(calls.setAgentOwnMode).toHaveBeenCalledWith("claude-code", "review");
  });

  it("offers History for a session that is not of today", async () => {
    await open();
    act(() => showAgent("OLD"));
    expect(screen.getByRole("button", { name: "See its work in History" })).toBeTruthy();
  });

  it("helps to connect the first one, and tests the server", async () => {
    found = { agents: [], together: [] };
    render(<AgentsView />);
    await screen.findByText("No agent has worked here today");
    fireEvent.click(screen.getAllByRole("button", { name: "Connect an agent" }).at(-1)!);
    const dialog = await screen.findByRole("dialog", { name: "Connect an agent" });
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Test" })));
    expect(within(dialog).getByText("It works. An agent finds 40 tools here.")).toBeTruthy();
  });

  it("names the rule for all agents in its bar, which opens their settings at the side", async () => {
    await open();
    const rule = await screen.findByRole("button", { name: "Agents: Balanced" });
    expect(rule.getAttribute("aria-pressed")).toBe("false");
    act(() => fireEvent.click(rule));
    expect(useAgentPanel.getState().open).toBe(true);
    expect(rule.getAttribute("aria-pressed")).toBe("true");
    act(() => fireEvent.click(rule));
    expect(useAgentPanel.getState().open).toBe(false);
  });
});
