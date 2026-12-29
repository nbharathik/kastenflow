// How often the whole window draws: not for what a save changes in the vault,
// in the state of saving, in the backup or in the list of pages.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

const drawn = vi.hoisted(() => vi.fn(() => null));
// Not memoised, so it draws each time the window does.
vi.mock("./StatusAway", () => ({ StatusLists: drawn, useNoStatusBar: () => true, Trouble: () => null }));

import { useHealth } from "../features/health/health-store";
import { loadNotePage } from "../features/workspace/page/LazyNotePage";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { applyRevision, useRevision } from "../features/workspace/revision";
import { useVaultStatus } from "../features/workspace/status";
import { useWorkspace } from "../features/workspace/store";
import { noteAt } from "../features/workspace/tree";
import { useShell } from "../lib/store";
import { AppShell } from "./AppShell";

beforeAll(async () => void (await loadNotePage()), 60_000);
beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("does not draw the window again for a save", async () => {
  const vault = new MemoryVault({ "library/one.md": "---\ntitle: One\n---\nText.\n" });
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 100))));
  const note = noteAt(useWorkspace.getState().notes, "library/one.md")!;
  const before = drawn.mock.calls.length;
  act(() => useShell.getState().setSaveState(note.path, "saving"));
  act(() => {
    const { revision } = useRevision.getState();
    applyRevision({ ...revision, all: revision.all + 1, notes: revision.notes + 1 });
  });
  act(() => useWorkspace.getState().noteChanged({ ...note, words: 7, title: "One, renamed" }));
  act(() => useVaultStatus.setState({ error: "The disk is full" }));
  act(() => useHealth.setState({ activity: null }));
  act(() => useShell.getState().setSaveState(note.path, "saved"));
  act(() => useVaultStatus.setState({ error: null }));
  expect(drawn.mock.calls.length - before).toBe(0);
  act(() => useShell.getState().toggleFocus());
  expect(drawn.mock.calls.length - before).toBeGreaterThan(0);
  act(() => useShell.getState().toggleFocus());
});
