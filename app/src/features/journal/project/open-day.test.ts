import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { activeTab, initialLayout } from "../../workspace/tabs";
import { openDayRight } from "./open-day";

const SEED: Record<string, string> = {
  "projects/trip/_project.md": "---\ntitle: Seaside trip\ntype: project\n---\nPlans.\n",
  "projects/trip/journal/2026/2026-10-02.md": "---\ntitle: 2026-10-02\ntype: journal\n---\n- 10:15 Packed\n",
  "journal/2026/2026-10-02.md": "---\ntitle: 2026-10-02\ntype: journal\n---\nMy own day.\n",
  "library/page.md": "---\ntitle: A page\n---\nText.\n",
};

let vault: MemoryVault;

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ ...derive(initialLayout()), toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().go({ view: "page", path: "library/page.md" });
});
afterEach(() => vi.restoreAllMocks());

const panes = () => useWorkspace.getState().layout.panes.map((p) => activeTab(p).place);

describe("opening a journal day in the pane on the right", () => {
  it("opens a project day that exists as an ordinary page in a pane of its own, the left page untouched", async () => {
    const journal = vi.spyOn(vault, "journal");
    const path = await openDayRight({ client: vault, folder: "trip", date: "2026-10-02", path: "projects/trip/journal/2026/2026-10-02.md" });
    expect(path).toBe("projects/trip/journal/2026/2026-10-02.md");
    expect(panes()).toEqual([
      { view: "page", path: "library/page.md" },
      { view: "page", path: "projects/trip/journal/2026/2026-10-02.md" },
    ]);
    expect(useWorkspace.getState().place.path).toBe("projects/trip/journal/2026/2026-10-02.md");
    // Looking at a day that is there makes nothing.
    expect(journal).not.toHaveBeenCalled();
  });

  it("makes a project day nobody wrote in through the core's journal op, once, when asked to open it", async () => {
    const journal = vi.spyOn(vault, "journal");
    const path = await openDayRight({ client: vault, folder: "trip", date: "2026-10-03", path: null });
    expect(journal).toHaveBeenCalledTimes(1);
    expect(journal).toHaveBeenCalledWith("2026-10-03", "trip");
    expect(path).toBe("projects/trip/journal/2026/2026-10-03.md");
    expect((await vault.read(path!)).meta.path).toBe(path);
    expect(panes()[1]).toEqual({ view: "page", path });
  });

  it("opens the vault journal day the same way, to the right, and makes no file for a day nobody wrote in", async () => {
    const journal = vi.spyOn(vault, "journal");
    const save = vi.spyOn(vault, "saveBody");
    await openDayRight({ client: vault, folder: null, date: "2026-10-05", path: null });
    expect(panes()).toEqual([{ view: "page", path: "library/page.md" }, { view: "journal", path: "journal/2026/2026-10-05.md" }]);
    expect(journal).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    await expect(vault.read("journal/2026/2026-10-05.md")).rejects.toBeTruthy();
  });

  it("keeps the pane on the left as it was when a second day is opened from the left", async () => {
    await openDayRight({ client: vault, folder: "trip", date: "2026-10-02", path: "projects/trip/journal/2026/2026-10-02.md" });
    // Back on the left page, the next day takes the same pane on the right.
    const left = useWorkspace.getState().layout.panes[0]!;
    useWorkspace.getState().focusPane(left.id);
    await openDayRight({ client: vault, folder: null, date: "2026-10-02", path: "journal/2026/2026-10-02.md" });
    const now = panes();
    expect(now).toHaveLength(2);
    expect(now[0]).toEqual({ view: "page", path: "library/page.md" });
    expect(now[1]!.view).toBe("journal");
  });

  it("says so and opens nothing when the day could not be made", async () => {
    vi.spyOn(vault, "journal").mockRejectedValue(new Error("The journal is locked"));
    const path = await openDayRight({ client: vault, folder: "trip", date: "2026-10-03", path: null });
    expect(path).toBeNull();
    expect(panes()).toHaveLength(1);
    expect(useWorkspace.getState().toasts.some((t) => t.text.includes("The journal is locked"))).toBe(true);
  });
});
