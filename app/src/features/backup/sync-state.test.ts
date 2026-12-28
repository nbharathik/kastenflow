// Every state of the sync, and which one wins where several are true.

import { describe, expect, it } from "vitest";

import type { BackupStatus } from "../../lib/vault/backup-types";
import type { VaultStatus } from "../../lib/vault/status-types";
import { fromOtherComputer, originalOf } from "./copies";
import { ATTENTION, syncStateOf, type SyncFacts } from "./sync-state";
import { describeCheck } from "./test-connection";

const NOW = Date.UTC(2026, 8, 25, 12);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const facts = (over: Partial<VaultStatus["backup"]> = {}, pending = 0): SyncFacts => ({
  history: true,
  remote: "https://github.com/ada/notes.git",
  backup: { state: "ok", lastPush: NOW - 2 * MIN, failures: 0, lastError: null, ...over },
  pending,
});
const richer = (over: Partial<BackupStatus> = {}) => ({ waiting: false, unpushed: 0, visibility: "private", paused: false, lostHistory: false, lastBackupAt: null, ...over }) as BackupStatus;
const stateOf = (vault: SyncFacts, backup: BackupStatus | null = richer(), clashes = 0) => syncStateOf(vault, backup, clashes, NOW);

describe("the sync's one state", () => {
  it("is calm when everything went through, and counts what waits", () => {
    expect(stateOf(facts())).toMatchObject({ state: "upToDate", label: "Up to date", detail: "Synced 2 minutes ago.", action: null });
    expect(stateOf(facts(), richer({ unpushed: 3 }))).toMatchObject({ state: "pending", label: "3 changes waiting", tone: "ok" });
    expect(stateOf(facts({}, 4), richer()).label).toBe("1 change waiting");
    expect(stateOf(facts({ syncing: true }), richer({ unpushed: 3 }))).toMatchObject({ state: "syncing", label: "Syncing" });
  });

  it("counts a change just saved before the richer status is read again, and not one that has gone", () => {
    expect(stateOf(facts({ unpushed: 1 }), richer({ unpushed: 0 })).label).toBe("1 change waiting");
    expect(stateOf(facts({ unpushed: 0 }), richer({ unpushed: 1 })).state).toBe("upToDate");
  });

  it("says how many files are in no backup, beside the word that all is well", () => {
    const skipped = [{ path: "film.mov", size: 120 * 1024 * 1024, since: "" }];
    expect(stateOf(facts(), richer({ skipped }))).toMatchObject({ state: "upToDate", label: "Up to date, 1 file left out" });
    expect(stateOf(facts({ leftOut: [{ path: "a.md", why: "it is locked" }] }), richer({ skipped })).label).toBe("Up to date, 2 files left out");
  });

  it("goes by the last sync, not only by the last thing sent", () => {
    expect(stateOf(facts({ state: "stale", lastPush: NOW - 2 * DAY, lastSync: NOW - 5 * MIN }))).toMatchObject({ state: "upToDate", detail: "Synced 5 minutes ago." });
    expect(stateOf(facts({ state: "failing", lastPush: NOW - 9 * DAY, lastSync: NOW - 5 * MIN })).state).toBe("upToDate");
    expect(stateOf(facts({ state: "stale", lastPush: NOW - 2 * DAY })).state).toBe("attention");
    expect(stateOf(facts({ state: "stale", lastPush: null })).label).toBe("Not synced yet");
  });

  it("tells at once why the first sync did not work, and does not promise that it starts by itself", () => {
    const first = (over: Partial<VaultStatus["backup"]>) => stateOf(facts({ state: "stale", lastPush: null, ...over }));
    expect(first({ failures: 1, lastError: "The repository was not found." })).toMatchObject({ state: "attention", tone: "failing", detail: "The repository was not found.", action: { id: "sync", label: "Try again" } });
    expect(first({ failures: 1, lastError: "GitHub did not take the sign-in." }).action?.id).toBe("signIn");
    expect(first({ failures: 2, lastError: "Could not reach GitHub.", offline: true }).state).toBe("offline");
    // One that worked before and failed a moment ago stays calm: the engine says when it has gone on for long.
    expect(stateOf(facts({ failures: 1, lastError: "The server is full." })).state).toBe("upToDate");
  });

  it("does not make an alarm of being offline", () => {
    const offline = stateOf(facts({ state: "failing", failures: 9, lastError: "Could not reach GitHub.", offline: true }), richer({ unpushed: 2 }));
    expect(offline).toMatchObject({ state: "offline", tone: "off", label: "Offline, will sync later", action: null });
    expect(offline.detail).toContain("2 changes are kept on this computer");
  });

  it("names one thing to do about each problem", () => {
    const failing = (lastError: string) => stateOf(facts({ state: "failing", failures: 3, lastError })).action;
    expect(failing("GitHub no longer takes the sign-in saved on this computer. Sign in again.")).toMatchObject({ id: "signIn", label: "Sign in again" });
    expect(failing("The server is full.")).toMatchObject({ id: "sync", label: "Try again" });
    expect(stateOf(facts({ state: "unconfirmed" })).action?.id).toBe("confirm");
    expect(stateOf(facts(), richer({ lostHistory: true })).action?.id).toBe("lostHistory");
    expect(stateOf(facts(), richer(), 2)).toMatchObject({ label: ATTENTION, action: { id: "clashes", label: "Settle 2 pages" } });
    expect(stateOf(facts(), richer(), 1).action?.label).toBe("Settle 1 page");
  });

  it("puts what the person must decide before everything else", () => {
    const all = facts({ state: "unconfirmed", syncing: true, offline: true, failures: 5, lastError: "x", behind: true });
    const open = richer({ visibility: "public", paused: true, lostHistory: true });
    expect(stateOf(all, open, 3).action?.id).toBe("publicRepo");
    expect(stateOf(all, richer({ lostHistory: true }), 3).action?.id).toBe("confirm");
    const going = facts({ state: "failing", failures: 5, lastError: "x", syncing: true, offline: true });
    expect(stateOf(going, richer(), 3).state).toBe("syncing");
    going.backup.syncing = false;
    expect(stateOf(going, richer(), 3).state).toBe("offline");
    going.backup.offline = false;
    expect(stateOf(going, richer(), 3).action?.id).toBe("sync");
  });
});

describe("the copies a sync leaves", () => {
  it("are known by their names, with the page they came from", () => {
    const copy = "library/Plan (from other computer 2026-09-28 10-20).md";
    expect(originalOf(copy)).toBe("library/Plan.md");
    expect(fromOtherComputer(copy)).toBe(true);
    expect(originalOf("library/Plan (conflict 2026-09-28 10-20).md")).toBe("library/Plan.md");
    expect(fromOtherComputer("library/Plan (conflict 2026-09-28 10-20).md")).toBe(false);
    expect(originalOf("library/Letter (from other computer.md")).toBeNull();
  });
});

describe("what a test of the connection says", () => {
  const found = { exists: true, visibility: "private", protection: { state: "protected", reason: null }, empty: false, content: "thisVault", writable: true } as const;
  it("says who can read it, whether it may be written, and how long it took", () => {
    expect(describeCheck("ada/notes", found, 420)).toEqual({ tone: "ok", text: "Reached ada/notes in 0.4 seconds. It is private. This sign-in may write to it." });
    expect(describeCheck("ada/notes", { ...found, visibility: "public" }, 1000)).toMatchObject({ tone: "warning", text: expect.stringContaining("anyone can read it") });
    expect(describeCheck("ada/notes", { ...found, writable: false }, 400).tone).toBe("failing");
    expect(describeCheck("ada/notes", { ...found, exists: false }, 400).text).toContain("no repository called ada/notes");
  });
});
