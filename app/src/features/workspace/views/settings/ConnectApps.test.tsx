// Settings → AI agents → Connect an app: each app with how it stands, a file shown before it is written, Claude Code set up at once.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SetupApp } from "../../../../lib/api";
import { useWorkspace } from "../../store";
import { ConnectApps } from "./ConnectApps";

const apps: SetupApp[] = [
  { id: "claude-code", label: "Claude Code (also the Code tab in Claude Desktop)", state: "ready", path: "C:\\bin\\claude.cmd" },
  { id: "claude-desktop", label: "Claude Desktop (chat)", state: "connected", path: "C:\\Users\\me\\AppData\\Roaming\\Claude\\claude_desktop_config.json" },
  { id: "cursor", label: "Cursor", state: "other", path: "C:\\Users\\me\\.cursor\\mcp.json" },
  { id: "codex", label: "Codex", state: "missing", path: "C:\\Users\\me\\.codex\\config.toml" },
];

const status = vi.fn(async () => apps);
const connect = vi.fn(async (id: string) => `Connected ${id}`);
const disconnect = vi.fn(async (id: string) => `Disconnected ${id}`);

vi.mock("../../../../lib/api", async (original) => ({
  ...(await original<object>()),
  mcpSetupStatus: () => status(),
  mcpSetupConnect: (id: string) => connect(id),
  mcpSetupDisconnect: (id: string) => disconnect(id),
}));

beforeEach(() => {
  status.mockClear();
  connect.mockClear();
  useWorkspace.setState({ toasts: [] });
});
afterEach(cleanup);

const line = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

describe("Connect an app", () => {
  it("lists each app with how it stands, and offers no button for one that is not here", async () => {
    render(<ConnectApps />);
    await screen.findByRole("list", { name: "Apps to connect" });
    expect(line("Claude Desktop (chat)").textContent).toContain("Connected to this vault");
    expect(within(line("Claude Desktop (chat)")).getByRole("button", { name: "Connect again" })).toBeTruthy();
    expect(within(line("Cursor")).getByRole("button", { name: "Switch to this vault" })).toBeTruthy();
    expect(line("Codex").textContent).toContain("Not on this computer");
    expect(within(line("Codex")).queryByRole("button")).toBeNull();
  });

  it("shows the file before writing it, and writes only on Connect", async () => {
    render(<ConnectApps />);
    await screen.findByRole("list", { name: "Apps to connect" });
    fireEvent.click(within(line("Cursor")).getByRole("button", { name: "Switch to this vault" }));
    expect(line("Cursor").textContent).toContain("C:\\Users\\me\\.cursor\\mcp.json");
    fireEvent.click(within(line("Cursor")).getByRole("button", { name: "Cancel" }));
    expect(connect).not.toHaveBeenCalled();
    fireEvent.click(within(line("Cursor")).getByRole("button", { name: "Switch to this vault" }));
    await act(async () => fireEvent.click(within(line("Cursor")).getByRole("button", { name: "Connect" })));
    expect(connect).toHaveBeenCalledWith("cursor");
    expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Connected cursor");
    // Asked again how things stand.
    expect(status).toHaveBeenCalledTimes(2);
  });

  it("takes a connected app off again, and offers that only where there is an entry", async () => {
    render(<ConnectApps />);
    await screen.findByRole("list", { name: "Apps to connect" });
    expect(screen.queryByRole("button", { name: /^Disconnect Claude Code/ })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Disconnect Claude Desktop (chat)" })));
    expect(disconnect).toHaveBeenCalledWith("claude-desktop");
    expect(status).toHaveBeenCalledTimes(2);
  });

  it("says so when the apps cannot be looked up, and looks again on request", async () => {
    status.mockRejectedValueOnce(new Error("No vault is open"));
    render(<ConnectApps />);
    expect(await screen.findByText("No vault is open")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(await screen.findByRole("list", { name: "Apps to connect" })).toBeTruthy();
  });

  it("sets up Claude Code with one click, through its own command", async () => {
    render(<ConnectApps />);
    await screen.findByRole("list", { name: "Apps to connect" });
    await act(async () => fireEvent.click(within(line("Claude Code (also the Code tab in Claude Desktop)")).getByRole("button", { name: "Connect" })));
    expect(connect).toHaveBeenCalledWith("claude-code");
  });
});
