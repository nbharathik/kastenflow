import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args), isTauri: () => false }));
vi.mock("./api", async (importOriginal) => ({ ...(await importOriginal<typeof import("./api")>()), canBackUp: () => true }));

import { useShell } from "../../lib/store";
import type { BackupStatus } from "../../lib/vault/backup-types";
import type { VaultStatus } from "../../lib/vault/types";
import { backedUp } from "../../shell/desktop-events";
import { registerWriter } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { runBackUpNow } from "./back-up-now";
import { runGetLatest } from "./latest";
import { tellPublic } from "./look";
import { useBackupPopover } from "./popover-state";
import { syncStateOf } from "./sync-state";

const toast = vi.fn();
const answers: Record<string, () => unknown> = {};
const asked = (command: string) => invoke.mock.calls.filter(([name]) => name === command).length;
const said = () => toast.mock.calls.at(-1) as [string, { failed?: boolean; action?: { label: string; run(): void }; again?(): void } | "failed" | undefined];

beforeEach(() => {
  toast.mockReset();
  invoke.mockReset();
  invoke.mockImplementation(async (name: string) => answers[name]?.());
  for (const name of Object.keys(answers)) delete answers[name];
  useWorkspace.setState({ toast });
  useBackupPopover.setState({ open: false });
  useShell.setState({ focusMode: false });
});

/** A page whose save keeps failing, until it is let go. */
let letGo: (() => void) | null = null;
afterEach(() => letGo?.());
function pageThatCannotBeSaved(title: string): void {
  let unsaved = true;
  const forget = registerWriter({ file: () => ({ path: `pages/${title}.md`, title }), flush: async () => {}, unsaved: () => unsaved });
  letGo = () => {
    unsaved = false;
    forget();
    letGo = null;
  };
}

describe("a backup that needs the person", () => {
  const isPublic = () => {
    throw { kind: "publicRepo", message: "ada/notes is public.", repo: "ada/notes" };
  };

  it("stops at a repository that became public, for a backup and for Get latest, and offers the choice", async () => {
    answers.backup_now = isPublic;
    answers.get_latest = isPublic;
    for (const ask of [runBackUpNow, () => runGetLatest()]) {
      useBackupPopover.setState({ open: false });
      expect(await ask()).toBeNull();
      const [words, how] = said();
      expect(words).toBe("ada/notes is public.");
      expect(how).toMatchObject({ failed: true, action: { label: "Choose" } });
      if (typeof how === "object") how.action?.run();
      expect(useBackupPopover.getState().open).toBe(true);
    }
  });

  it("offers to try anything else again", async () => {
    answers.get_latest = () => {
      throw { kind: "other", message: "Could not reach GitHub." };
    };
    await runGetLatest();
    const [words, how] = said();
    expect(words).toBe("Could not reach GitHub.");
    expect(how).toMatchObject({ failed: true });
    if (typeof how === "object") how.again?.();
    await vi.waitFor(() => expect(asked("get_latest")).toBe(2));
  });

  it("says once that the backup is paused, and the status bar says it for as long", () => {
    const paused = { visibility: "public", paused: true } as BackupStatus;
    const vault = { history: true, remote: "https://github.com/ada/notes.git", backup: { state: "unconfirmed", lastPush: null, failures: 0, lastError: null } } as VaultStatus;
    const told = { paused: false };
    tellPublic(paused, told);
    tellPublic(paused, told);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(said()[1]).toMatchObject({ failed: true, action: { label: "Choose" } });
    expect(syncStateOf(vault, paused)).toMatchObject({ state: "attention", tone: "failing", action: { id: "publicRepo" } });
    expect(syncStateOf(vault, { ...paused, paused: false }).action?.id).toBe("confirm");
  });

  it("shows what the tray's backup left to decide", () => {
    backedUp({ words: "Backed up: 2 changes sent.", ok: true, settle: false });
    expect(said()).toEqual(["Backed up: 2 changes sent.", undefined]);
    expect(useBackupPopover.getState().open).toBe(false);
    backedUp({ words: "ada/notes is public.", ok: false, settle: true });
    expect(said()).toEqual(["ada/notes is public.", "failed"]);
    expect(useBackupPopover.getState().open).toBe(true);
  });
});

describe("a page that cannot be saved", () => {
  it("keeps Get latest from bringing anything in", async () => {
    pageThatCannotBeSaved("Plan");
    expect(await runGetLatest()).toBeNull();
    expect(asked("get_latest")).toBe(0);
    expect(said()[0]).toContain("“Plan” could not be saved");
  });

  it("does not keep the rest from being backed up, and is named", async () => {
    pageThatCannotBeSaved("Plan");
    answers.backup_now = () => ({ answer: "done", sent: 3 });
    await runBackUpNow();
    expect(said()).toEqual(["Backed up: 3 changes sent. “Plan” could not be saved, so its last changes are not in the backup yet", "failed"]);
  });
});
