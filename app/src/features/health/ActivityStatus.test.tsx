// The indicator in the status area: its words follow the state the window has,
// it reads the health report without changing anything, and a click goes to
// what needs a look.

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { announceIn } from "../../lib/say";
import { useShell } from "../../lib/store";
import type { Health } from "../../lib/vault/health-types";
import { previewHealth } from "../workspace/preview/memory-health";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useRevision } from "../workspace/revision";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { useSettingsJump } from "../workspace/views/settings/jump";
import { ActivityStatus } from "./ActivityStatus";
import { useActivityWatch } from "./activity-now";
import { useHealth } from "./health-store";

const REVISION = { epoch: 1, all: 0, notes: 0, boards: 0, decks: 0, tags: 0, references: 0, collections: 0, annotations: 0 };
const report = (patch: Partial<Health> = {}): Health => ({
  ...previewHealth({ revision: REVISION, counts: { notes: 1, boards: 0, decks: 0, diagrams: 0, sources: 0, assets: 0 }, trash: 0, conflicts: [], indexed: 1 }),
  ...patch,
});

let vault: MemoryVault;

/** The light look the vault answers with (a whole report has every field of it). */
function answer(health: Health) {
  vi.spyOn(vault, "vaultActivity").mockResolvedValue(health);
}

beforeEach(async () => {
  vault = new MemoryVault({ "library/a.md": "---\ntitle: A\n---\nText\n" });
  useHealth.setState({ health: null, activity: null, error: null });
  useShell.setState({ saveStates: {} });
  useVaultStatus.setState({ status: null, error: null });
  useSettingsJump.setState({ target: null });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ place: { view: "home" } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useWorkspace.setState({ client: null });
});

/** The indicator, with the look the window keeps on it. */
function Bar() {
  useActivityWatch();
  return <ActivityStatus />;
}

const indicator = () => document.querySelector<HTMLElement>("[data-activity]")!;

describe("the activity indicator in the status area", () => {
  it("looks again after a change to any file or a backup, and not while nothing happens", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    try {
      answer(report());
      const settled = () => act(async () => vi.advanceTimersByTimeAsync(500));
      render(<Bar />);
      await settled();
      const looks = () => vi.mocked(vault.vaultActivity).mock.calls.length;
      const first = looks();
      await act(async () => vi.advanceTimersByTimeAsync(4 * 60_000));
      expect(looks()).toBe(first);
      // A proposal's file moves only the counter of everything.
      act(() => useRevision.setState((s) => ({ revision: { ...s.revision, all: s.revision.all + 1 } })));
      await settled();
      expect(looks()).toBe(first + 1);
      const status = await vault.status();
      act(() => useVaultStatus.setState({ status }));
      await settled();
      const before = looks();
      act(() => useVaultStatus.setState({ status: { ...status, backup: { ...status.backup, state: "failing" } } }));
      await settled();
      expect(looks()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says Saved when all is well", async () => {
    answer(report());
    render(<Bar />);
    expect(indicator().dataset.activity).toBe("saved");
    expect(indicator().textContent).toContain("Saved");
    await waitFor(() => expect(vault.vaultActivity).toHaveBeenCalled());
  });

  it("takes only the light look: the full report is not read for the bar", async () => {
    answer(report());
    const whole = vi.spyOn(vault, "vaultHealth");
    render(<Bar />);
    await waitFor(() => expect(vault.vaultActivity).toHaveBeenCalled());
    expect(whole).not.toHaveBeenCalled();
  });

  it("follows each page's save state: Saving while it is edited, Failed when it could not be saved", async () => {
    answer(report());
    // What a screen reader hears: nothing of the way there, only that it failed and that it works again.
    const region = document.createElement("div");
    announceIn("polite", region);
    announceIn("now", region);
    render(<Bar />);
    act(() => useShell.getState().setSaveState("library/a.md", "edited"));
    expect(indicator().dataset.activity).toBe("saving");
    expect(indicator().textContent).toContain("Saving…");
    expect(region.textContent).toBe("");
    act(() => useShell.getState().setSaveState("library/a.md", "failed"));
    expect(indicator().dataset.activity).toBe("failed");
    expect(indicator().getAttribute("title")).toContain("library/a.md could not be saved");
    expect(region.textContent).toContain("library/a.md could not be saved");
    act(() => useShell.getState().setSaveState("library/a.md", "saved"));
    expect(indicator().dataset.activity).toBe("saved");
    expect(region.textContent).toBe("Working again: your changes are being saved.");
    announceIn("polite", null);
    announceIn("now", null);
  });

  it("reads the health report: Indexing for files the index has not taken, with the others counted behind it", async () => {
    answer(report({ index: { notes: 1, unindexed: 2, schema: 1 }, backup: { state: "stale", lastPush: 1, failures: 0, lastError: null } }));
    render(<Bar />);
    await waitFor(() => expect(indicator().dataset.activity).toBe("indexing"));
    expect(indicator().textContent).toContain("Indexing…");
    // One more thing is going on: the stale backup.
    expect(indicator().textContent).toContain("+1");
    expect(indicator().getAttribute("title")).toContain("over a day old");
  });

  it("says once, in a toast, what was put right", async () => {
    const notice = "The search index was damaged, so it was made again from your notes. Nothing was lost";
    answer(report({ notices: [notice] }));
    useWorkspace.setState({ toasts: [] });
    await act(() => useHealth.getState().refreshActivity());
    await act(() => useHealth.getState().refreshActivity());
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual([notice]);
  });

  it("says Proposed with how many, and a click goes to Review", async () => {
    answer(report({ proposals: 3 }));
    render(<Bar />);
    await waitFor(() => expect(indicator().dataset.activity).toBe("proposed"));
    expect(indicator().textContent).toContain("Proposed");
    expect(indicator().textContent).toContain("· 3");
    fireEvent.click(indicator());
    expect(useWorkspace.getState().place.view).toBe("review");
  });

  it("says External changes, and a click goes to the health page in Settings", async () => {
    answer(report({ conflicts: ["a (conflict 2026-10-11 09-30).md"] }));
    render(<Bar />);
    await waitFor(() => expect(indicator().dataset.activity).toBe("external"));
    expect(indicator().textContent).toContain("External changes");
    fireEvent.click(indicator());
    expect(useSettingsJump.getState().target).toEqual({ group: "history", row: "history.health" });
    expect(useWorkspace.getState().place.view).toBe("settings");
  });

  it("looks and changes nothing: no note is written by reading the report or clicking", async () => {
    answer(report({ conflicts: ["a (conflict 2026-10-11 09-30).md"] }));
    const before = (await vault.list()).map((n) => `${n.path}:${n.title}`);
    const writes = [vi.spyOn(vault, "saveBody"), vi.spyOn(vault, "create"), vi.spyOn(vault, "rename"), vi.spyOn(vault, "trash")];
    render(<Bar />);
    await waitFor(() => expect(indicator().dataset.activity).toBe("external"));
    fireEvent.click(indicator());
    for (const spy of writes) expect(spy).not.toHaveBeenCalled();
    expect((await vault.list()).map((n) => `${n.path}:${n.title}`)).toEqual(before);
  });

  it("draws nothing before a vault is open", () => {
    useWorkspace.setState({ client: null });
    render(<Bar />);
    expect(document.querySelector("[data-activity]")).toBeNull();
  });
});
