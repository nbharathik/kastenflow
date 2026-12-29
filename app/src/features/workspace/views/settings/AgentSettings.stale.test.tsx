// Settings → AI agents: one quiet line when the agent that last connected was offered an older server than the app
// ships, with the setup line to copy. Nothing at all when the builds match.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../preview/memory-vault";
import { useWorkspace } from "../../store";

const warning = vi.hoisted(() => ({ text: null as string | null }));
vi.mock("../../../../lib/api", async (original) => ({
  ...(await original<typeof import("../../../../lib/api")>()),
  mcpBuildWarning: async () => warning.text,
}));

import { AgentSettings } from "./AgentSettings";

const writeText = vi.fn(async (_text: string) => {});

beforeEach(async () => {
  localStorage.clear();
  writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  await useWorkspace.getState().connect({ client: new MemoryVault({}) });
});
afterEach(cleanup);

describe("Settings → AI agents, an older server", () => {
  it("says so in one line and offers the setup line to copy", async () => {
    warning.text = "Claude Code is using an older KastenFlow server (90 tools). Copy the setup line.";
    render(<AgentSettings />);
    const section = await screen.findByRole("region", { name: "Connect by hand" });
    expect(await within(section).findByText(/older KastenFlow server \(90 tools\)/)).toBeTruthy();
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Copy the setup line" })));
    expect(writeText).toHaveBeenLastCalledWith('claude mcp add --scope user kasten -- kasten-mcp --vault "~/Notes"');
  });

  it("says nothing when the builds match", async () => {
    warning.text = null;
    render(<AgentSettings />);
    const section = await screen.findByRole("region", { name: "Connect by hand" });
    expect(section.textContent).not.toContain("older KastenFlow server");
    expect(within(section).queryByRole("button", { name: "Copy the setup line" })).toBeNull();
  });
});
