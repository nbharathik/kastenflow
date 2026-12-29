// A page open in two windows: what one of them does to the page's file reaches the typing in the other.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ told: [] as [string, unknown][], heard: new Map<string, (event: { payload: unknown }) => void>() }));
vi.mock("../../lib/api", async (original) => ({ ...(await original<object>()), inTauri: () => true }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, run: (event: { payload: unknown }) => void) => {
    app.heard.set(name, run);
    return () => {};
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async (command: string, args: unknown) => void app.told.push([command, args]) }));

import type { VaultClient } from "../../lib/vault/types";
import { useNoteSession } from "./page/use-note-session";
import { MemoryVault } from "./preview/memory-vault";
import { startLive } from "./status";
import { useWorkspace } from "./store";
import { withSaves } from "./with-saves";

const ALPHA = "library/alpha.md";
const SEED = { [ALPHA]: "---\nid: 01K5Y2WE1C0MEALPHA00000001\ntitle: Alpha\n---\nFirst line\n" };

let stop = () => {};
beforeEach(() => {
  localStorage.clear();
  app.told = [];
  app.heard.clear();
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => {
  stop();
  cleanup();
});

it("tells the other windows where a page went", async () => {
  const vault = new MemoryVault(SEED);
  const client = withSaves({ rename: (path: string, title: string) => vault.rename(path, title) } as unknown as VaultClient);
  await client.rename(ALPHA, "Beta");
  expect(app.told.find(([command]) => command === "tell_windows")?.[1]).toMatchObject({ moves: [[ALPHA, "library/beta.md"]] });
});

it("typing goes on in a page that the other window renamed, not in a second page", async () => {
  const vault = new MemoryVault(SEED);
  const { result } = renderHook(() => useNoteSession(vault, ALPHA));
  await waitFor(() => expect(result.current.loaded?.body).toBe("First line\n"));
  stop = startLive(vault);
  const session = result.current.session.current!;
  session.editBody("First line\nTyped here\n");

  // Renamed past this window, as its other one does.
  await vault.rename(ALPHA, "Beta");
  await act(async () => app.heard.get("kasten://window-saved")!({ payload: { paths: [ALPHA, "library/beta.md"], moves: [[ALPHA, "library/beta.md"]] } }));
  await act(() => session.flush());

  expect((await vault.list()).map((note) => note.title)).toEqual(["Beta"]);
  expect((await vault.read("library/beta.md")).text).toContain("First line\nTyped here\n");
  expect(session.path).toBe("library/beta.md");
});
