import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("./api", async (importOriginal) => ({ ...(await importOriginal<typeof import("./api")>()), canBackUp: () => true }));

import { useShell } from "../../lib/store";
import type { BackUpNow, BackupStatus } from "../../lib/vault/backup-types";
import type { VaultStatus } from "../../lib/vault/types";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { githubPage, runBackUpNow, sayBackUpNow } from "./back-up-now";
import { hasUnsavedEdits, lookOnce, tellLook } from "./look";
import { popoverView } from "./popover-model";
import { WHEN, whenOf } from "./schedule";
import { StatusPopover } from "./StatusPopover";
import { BackupCard, cardPutAway, CARD_RETURNS_MS, putCardAway } from "./told-up-front";
import { LOST_WHY } from "./sync-state";
import { useBackupStatus } from "./use-backup-status";

const NOW = Date.parse("2026-10-22T12:00:00Z");
const MIN = 60_000;

const vault = (over: Partial<VaultStatus["backup"]> = {}): VaultStatus => ({
  name: "Notes",
  root: "/n",
  history: true,
  remote: "https://github.com/ada/notes.git",
  backup: { state: "ok", lastPush: NOW - 2 * MIN, failures: 0, lastError: null, ...over },
  pending: 0,
});
const backup = (over: Partial<BackupStatus> = {}): BackupStatus => ({
  waiting: false,
  unpushed: 0,
  verifiedAt: null,
  skipped: [],
  warn: [],
  visibility: "private",
  paused: false,
  protection: { state: "protected", reason: null },
  lostHistory: false,
  recoveredBranch: null,
  lastBackupAt: null,
  repoSize: null,
  repoUrl: "https://github.com/ada/notes.git",
  ...over,
});

beforeEach(() => {
  invoke.mockReset();
  localStorage.clear();
  useWorkspace.setState({ toast: vi.fn() });
});
afterEach(cleanup);

describe("what the popover says", () => {
  it("shows what waits and when it was verified", () => {
    const view = popoverView(vault(), backup({ unpushed: 3, verifiedAt: new Date(NOW - 2 * 24 * 60 * MIN).toISOString() }), NOW);
    expect(view.waiting).toBe("3 changes waiting");
    expect(view.verified).toBe("Verified 2 days ago");
    expect(popoverView(vault(), backup({ unpushed: 1 }), NOW).waiting).toBe("1 change waiting");
  });

  it("names a file over 100 MB, a public repository, lost history and being off", () => {
    const view = popoverView(vault(), backup({ skipped: [{ path: "big.bin", size: 120 * 1024 * 1024, since: "x" }], visibility: "public", paused: true, lostHistory: true }), NOW);
    expect(view.skipped[0]?.text).toBe("Not backed up: big.bin is 120 MB, over GitHub's 100 MB limit");
    expect([view.publicRepo, view.lostHistory]).toEqual([true, true]);
    expect(popoverView(vault({ state: "off" }), null, NOW).off).toBe(true);
    expect(popoverView(null, null, NOW).off).toBe(true);
  });

  it("says why it is not working, with the way on", async () => {
    useVaultStatus.setState({ status: vault({ state: "failing", failures: 3, lastError: "The server said no." }) });
    useBackupStatus.setState({ status: backup() });
    render(<StatusPopover anchor={{ current: null }} onClose={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("Needs attentionThe server said no.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("draws the waiting count, the red public line and the lost-history choice", () => {
    useVaultStatus.setState({ status: vault() });
    useBackupStatus.setState({ status: backup({ unpushed: 3, visibility: "public", paused: true, lostHistory: true }) });
    render(<StatusPopover anchor={{ current: null }} onClose={() => {}} />);
    expect(screen.getByText("3 changes waiting")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make it private" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "I want a public backup" })).toBeTruthy();
    expect(screen.getByText(LOST_WHY)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save my full history as a copy there" })).toBeTruthy();
  });

  it("carries on with the backup as it is now, from the lost-history state", async () => {
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    useVaultStatus.setState({ status: vault() });
    useBackupStatus.setState({ status: backup({ lostHistory: true }) });
    invoke.mockImplementation(async (name: string) => (name === "backup_carry_on" ? { tip: "abc", canPush: true } : undefined));
    render(<StatusPopover anchor={{ current: null }} onClose={() => {}} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Carry on with the backup as it is now" })));
    expect(invoke).toHaveBeenCalledWith("backup_carry_on");
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("Carrying on"));
  });

  it("offers only setup while backup is off", () => {
    useVaultStatus.setState({ status: vault({ state: "off", lastPush: null }) });
    useBackupStatus.setState({ status: null });
    render(<StatusPopover anchor={{ current: null }} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Set up sync" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
  });
});

describe("Back up now always answers", () => {
  it("says done, nothing to do, or the reason", () => {
    const say = (a: BackUpNow) => sayBackUpNow(a);
    expect(say({ answer: "done", sent: 1 })).toBe("Backed up: 1 change sent.");
    expect(say({ answer: "done", sent: 4 })).toBe("Backed up: 4 changes sent.");
    expect(say({ answer: "nothingToDo" })).toContain("Nothing to back up");
    expect(say({ answer: "not", reason: { kind: "behind" } })).toContain("Get the latest first");
    expect(say({ answer: "not", reason: { kind: "failed", message: "Offline." } })).toBe("Offline.");
  });

  it("syncs from the popover's button", async () => {
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    useVaultStatus.setState({ status: vault() });
    useBackupStatus.setState({ status: backup() });
    const quiet = { result: "synced", brought: 0, files: 0, sent: 0, copies: [], setAside: [], captured: { notes: 0, lines: 0 } };
    invoke.mockImplementation(async (name: string) => (name === "sync_now" ? quiet : undefined));
    render(<StatusPopover anchor={{ current: null }} onClose={() => {}} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sync now" })));
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledWith("sync_now", { unsavedEdits: false }));
    expect(toast).toHaveBeenCalledWith("Everything is up to date", undefined);
  });

  it("writes the backup file too, where a folder is set, and says so when that is the only backup", async () => {
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    const { refresh } = useVaultStatus.getState();
    useVaultStatus.setState({ refresh: async () => {}, status: { ...vault({ state: "off" }), remote: null, backupFolder: "/disk" } });
    let written = true;
    let remote: BackUpNow = { answer: "not", reason: { kind: "noBackup" } };
    invoke.mockImplementation(async (name: string) => {
      if (name === "backup_file_now") return { path: "x", head: "h", written, bytes: 1, removed: [], kept: [] };
      return name === "backup_now" ? remote : undefined;
    });
    await runBackUpNow();
    expect(toast).toHaveBeenLastCalledWith("Backed up: a new backup file is in your folder.", undefined);
    written = false;
    await runBackUpNow();
    expect(toast.mock.lastCall![0]).toContain("newest backup file already has every change");
    remote = { answer: "done", sent: 2 };
    await runBackUpNow();
    expect(toast).toHaveBeenLastCalledWith("Backed up: 2 changes sent.", undefined);
    expect(invoke.mock.calls.filter(([name]) => name === "backup_file_now")).toHaveLength(3);
    invoke.mockImplementation(async (name: string) => {
      if (name === "backup_file_now") throw "The disk is full";
      return name === "backup_now" ? remote : undefined;
    });
    await runBackUpNow();
    expect(toast).toHaveBeenLastCalledWith("The backup file could not be written: The disk is full", expect.objectContaining({ failed: true }));
    useVaultStatus.setState({ refresh });
  });

  it("finds the web page of a GitHub backup, however its address is spelled", () => {
    for (const address of ["https://github.com/Ada/notes.git", "https://github.com/Ada/notes/", "git@github.com:Ada/notes.git", "ssh://git@github.com/Ada/notes.git", "ssh://git@ssh.github.com:443/Ada/notes.git", "HTTPS://GitHub.com/Ada/notes", "https://www.github.com/Ada/notes.git"]) {
      expect(githubPage(address), address).toBe("https://github.com/Ada/notes");
    }
    for (const address of ["https://gitlab.com/ada/notes.git", "https://github.com.evil.example/ada/notes.git", "https://github.com@evil.example/ada/notes.git", "git@evil.example:github.com/ada/notes.git", "https://notgithub.com/ada/notes.git", "https://github.com/ada", "/local/path.git"]) {
      expect(githubPage(address), address).toBeNull();
    }
  });

  it("offers the choice about a public repository at an SSH address too", () => {
    useVaultStatus.setState({ status: { ...vault({ state: "unconfirmed" }), remote: "git@github.com:ada/notes.git" } });
    useBackupStatus.setState({ status: backup({ visibility: "public", paused: true }) });
    render(<StatusPopover anchor={{ current: null }} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Make it private" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open on GitHub" })).toBeTruthy();
  });
});

describe("when to back up", () => {
  it("reads the three choices from the two numbers and back", () => {
    for (const when of ["work", "hourly", "hand"] as const) expect(whenOf(WHEN[when])).toBe(when);
    expect(whenOf({ push_delay_seconds: 30, push_interval_minutes: 5 })).toBe("work");
    // What "As I work" wrote into the settings before it became quicker.
    expect(whenOf({ push_delay_seconds: 120, push_interval_minutes: 60 })).toBe("work");
  });
});

describe("looking for other computers' changes", () => {
  it("counts any page not saved as unsaved edits", () => {
    useShell.setState({ saveStates: { "a.md": "saved" } });
    expect(hasUnsavedEdits()).toBe(false);
    useShell.setState({ saveStates: { "a.md": "saved", "b.md": "edited" } });
    expect(hasUnsavedEdits()).toBe(true);
    useShell.setState({ saveStates: {} });
  });

  it("tells the engine about unsaved edits, and asks nothing when no look is due", async () => {
    useShell.setState({ saveStates: { "b.md": "saving" } });
    invoke.mockImplementation(async (name: string) => (name === "backup_look_due" ? { due: false, canTakeIn: false } : undefined));
    expect(await lookOnce()).toBeNull();
    expect(invoke).toHaveBeenCalledWith("backup_look_due", { unsavedEdits: true });
    expect(invoke).not.toHaveBeenCalledWith("backup_look", expect.anything());
    useShell.setState({ saveStates: {} });
  });

  it("says what came in, with a See changes button that opens History; asking first is said once", () => {
    const toast = vi.fn();
    const go = vi.fn();
    useWorkspace.setState({ toast, go, refresh: vi.fn(async () => {}) });
    tellLook({ result: "synced", brought: 4, files: 2, sent: 0, copies: [], setAside: [], captured: { notes: 0, lines: 0 } }, { available: false });
    expect(toast.mock.calls[0]?.[1].label).toBe("See changes");
    toast.mock.calls[0]?.[1].run();
    expect(go).toHaveBeenCalledWith({ view: "history" });
    toast.mockClear();
    const told = { available: false };
    tellLook({ result: "available" }, told);
    tellLook({ result: "available" }, told);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0]?.[1].label).toBe("Sync now");
    tellLook({ result: "held", why: "unsavedEdits" }, told);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("offers Undo when only journal lines came from the phone, and the inbox when a note did", () => {
    const toast = vi.fn();
    useWorkspace.setState({ toast, refresh: vi.fn(async () => {}) });
    const came = { result: "synced" as const, brought: 1, files: 1, sent: 1, copies: [], setAside: [] };
    tellLook({ ...came, captured: { notes: 0, lines: 2, commit: "c1" } }, { available: false });
    expect(toast).toHaveBeenLastCalledWith("2 captured on the go", expect.objectContaining({ label: "Undo" }));
    tellLook({ ...came, captured: { notes: 1, lines: 2, commit: "c1" } }, { available: false });
    expect(toast).toHaveBeenLastCalledWith("3 captured on the go", expect.objectContaining({ label: "Open inbox" }));
    tellLook({ ...came, captured: { notes: 0, lines: 2, commit: null } }, { available: false });
    expect(toast).toHaveBeenLastCalledWith("2 captured on the go", expect.objectContaining({ label: "See changes" }));
  });
});

describe("the Home card", () => {
  it("shows only while history is kept without a backup, and goes with Not now", () => {
    useVaultStatus.setState({ status: vault() });
    render(<BackupCard />);
    const card = () => screen.queryByRole("region", { name: "Keep your notes safe" });
    expect(card()).toBeNull();
    act(() => useVaultStatus.setState({ status: vault({ state: "off" }) }));
    expect(card()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(card()).toBeNull();
    localStorage.clear();
  });

  it("stays away for 7 days once put away, then returns", () => {
    expect(cardPutAway(NOW)).toBe(false);
    putCardAway(NOW);
    expect(cardPutAway(NOW + CARD_RETURNS_MS - 1)).toBe(true);
    expect(cardPutAway(NOW + CARD_RETURNS_MS + 1)).toBe(false);
  });
});
