// Settings → Agents → one agent's own settings: the program's path, the model,
// extra arguments, and the permission mode (ask first, which is not a choice).

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../chat/agents/client", () => ({
  listAgents: vi.fn(),
  testAgent: vi.fn(),
  answerApproval: vi.fn(),
  agentPrefs: vi.fn(),
  saveAgentPrefs: vi.fn(),
}));

import { agentPrefs, listAgents, saveAgentPrefs, testAgent } from "../../../chat/agents/client";
import type { AgentInfo } from "../../../chat/agents/types";
import AgentPrefsForm from "./AgentPrefsForm";
import { CodingAgents } from "./CodingAgents";
import { Group } from "./parts";

const EMPTY = { command: "", model: "", extraArgs: [] };

beforeEach(() => {
  vi.mocked(agentPrefs).mockResolvedValue({ "claude-code": { ...EMPTY, model: "sonnet" }, opencode: EMPTY });
  vi.mocked(saveAgentPrefs).mockReset();
});
afterEach(cleanup);

const open = async () => {
  render(<AgentPrefsForm id="claude-code" label="Claude Code" />);
  await act(async () => {});
};

describe("An agent's own settings", () => {
  it("shows what is kept, and the permission mode as ask first, not as a choice", async () => {
    await open();
    expect((screen.getByLabelText("Claude Code model") as HTMLInputElement).value).toBe("sonnet");
    expect((screen.getByLabelText("Claude Code program path") as HTMLInputElement).value).toBe("");
    expect(screen.getByText(/Ask first/)).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("keeps the words typed, one argument per word, and says it was kept", async () => {
    vi.mocked(saveAgentPrefs).mockResolvedValue({ "claude-code": { command: "C:\\Tools\\claude.exe", model: "opus", extraArgs: ["--verbose", "--max-turns=8"] }, opencode: EMPTY });
    await open();
    fireEvent.change(screen.getByLabelText("Claude Code program path"), { target: { value: " C:\\Tools\\claude.exe " } });
    fireEvent.change(screen.getByLabelText("Claude Code model"), { target: { value: "opus" } });
    fireEvent.change(screen.getByLabelText("Claude Code extra arguments"), { target: { value: "--verbose  --max-turns=8" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save Claude Code settings" })));
    expect(saveAgentPrefs).toHaveBeenCalledWith("claude-code", { command: "C:\\Tools\\claude.exe", model: "opus", extraArgs: ["--verbose", "--max-turns=8"] });
    expect((await screen.findByRole("status")).textContent).toContain("Saved");
  });

  it("shows a refusal in words next to the fields, and keeps what was typed", async () => {
    vi.mocked(saveAgentPrefs).mockRejectedValue("“--permission-mode” is not allowed here: it would change what KastenFlow sets for safety.");
    await open();
    fireEvent.change(screen.getByLabelText("Claude Code extra arguments"), { target: { value: "--permission-mode" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save Claude Code settings" })));
    expect((await screen.findByRole("alert")).textContent).toContain("not allowed here");
    expect((screen.getByLabelText("Claude Code extra arguments") as HTMLInputElement).value).toBe("--permission-mode");
  });

  it("says what OpenCode really does with a question: it refuses what it is not allowed, it does not come back to the chat", async () => {
    render(<AgentPrefsForm id="opencode" label="OpenCode" />);
    await act(async () => {});
    const words = screen.getByText(/Permission mode/).textContent ?? "";
    expect(words).toContain("OpenCode");
    expect(words).toContain("refuses");
    expect(words).not.toContain("allow or deny");
  });

  it("says nothing is secret here, and that a key is not typed in these fields", async () => {
    await open();
    expect(screen.getByText(/keys stay with the program/i)).toBeTruthy();
  });
});

describe("In the list of agents", () => {
  const CODE: AgentInfo = { id: "claude-code", label: "Claude Code", provider: "Claude Code (CLI)", found: true, path: "C:\\c.exe", version: "2.1.211", install: "i", signIn: "s" };
  it("opens one agent's settings from the keyboard and loads them only then", async () => {
    vi.mocked(listAgents).mockResolvedValue([CODE]);
    vi.mocked(testAgent).mockReset();
    render(
      <Group title="Coding agents in the chat" sub>
        <CodingAgents />
      </Group>,
    );
    await act(async () => {});
    expect(agentPrefs).not.toHaveBeenCalled();
    const button = screen.getByRole("button", { name: "Settings for Claude Code" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByLabelText("Claude Code model")).toBeTruthy();
  });
});
