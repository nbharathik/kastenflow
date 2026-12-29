// No command is silent: one that has nothing to work on says so when its key is pressed.

import { beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { newDraft } from "../drafts";
import { MemoryVault } from "../preview/memory-vault";
import { loadCommands, runFor } from "../shortcuts";
import { useWorkspace } from "../store";
import { activeTab, focusedPane } from "../tabs";
import { allCommands } from "./commands";
import { fitsHere, missing } from "./needs";

const ws = () => useWorkspace.getState();
const last = () => ws().toasts.at(-1)?.text;

beforeEach(async () => {
  localStorage.clear();
  await loadCommands();
  useShell.setState({ focusMode: false, panels: [] });
  await ws().connect({ client: new MemoryVault({ "library/trip.md": "---\ntitle: Trip\n---\nPack.\n" }) });
  useWorkspace.setState({ toasts: [] });
}, 90_000);

describe("a command with nothing to work on", () => {
  it("has a reason of its own, whatever it is", () => {
    const silent: string[] = [];
    for (const view of ["home", "tasks"] as const) {
      ws().go({ view });
      for (const command of allCommands()) {
        if (fitsHere(command)) continue;
        // Turning on what is on is never offered, and no key can be set for it.
        if (/^plugin-(on|off)-/.test(command.id) || command.id.startsWith("latex-")) continue;
        if (/nothing here for this command/.test(missing(command) ?? "")) silent.push(command.id);
      }
    }
    expect(silent).toEqual([]);
  });

  it("says so when its key is pressed", () => {
    ws().go({ view: "tasks" });
    const says: Record<string, string> = {
      "rename-page": "Open a page first",
      "board-focus": "Open a whiteboard first",
      "close-pane": "There is only one pane",
      "reopen-tab": "No closed tab to open again",
      "next-tab": "This is the only tab",
      panel: "The right panel belongs to a page. Open one first",
      "toggle-properties": "Open a page first",
      "last-typed": "You have not typed anything since the window opened",
      "gone-command": "The command of this key is not available here. Its plugin may be off",
    };
    for (const [id, text] of Object.entries(says)) {
      runFor(id)!();
      expect(last(), id).toBe(text);
    }
  });

  it("asks for a first word on a new page", () => {
    ws().go({ view: "page", path: newDraft({ kind: "page", title: "" }) });
    runFor("copy-link")!();
    expect(last()).toBe("Write something on this page first");
  });

  it("says that a pinned tab stays, and unpins it when asked", () => {
    ws().openPath("library/trip.md");
    runFor("pin-tab")!();
    runFor("close-tab")!();
    expect(last()).toBe("This tab is pinned, so it stays");
    void ws().toasts.at(-1)!.action!.run();
    expect(activeTab(focusedPane(ws().layout)).pinned).toBe(false);
  });

  it("leaves focus mode for what focus mode hides", () => {
    ws().openPath("library/trip.md");
    useShell.setState({ focusMode: true });
    runFor("panel")!();
    expect(useShell.getState()).toMatchObject({ focusMode: false, panels: [ws().layout.focus] });
  });
});
