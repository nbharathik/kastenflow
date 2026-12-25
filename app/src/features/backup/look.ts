// Syncing with the backup by itself, and when asked: what other computers and
// the phone sent comes in, joined with what was written here, and the result
// goes out. The engine decides when a sync is due (every few minutes, and at
// once after a push somebody was quicker than); this side ticks each minute
// and says whether any open page has unsaved edits, because only the window
// knows. Nothing is brought in under them: it is tried again a moment later.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import { useShell } from "../../lib/store";
import { startInterval } from "../../lib/use-interval";
import type { BackupStatus, HeldWhy, LookDue } from "../../lib/vault/backup-types";
import type { SyncAnswer } from "../../lib/vault/sync-types";
import { writeEverythingOrStop } from "../workspace/page/before-exit";
import { useVaultStatus } from "../workspace/status";
import { unsavedNow } from "../workspace/page/open-page";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import { canBackUp } from "./api";
import { tellNotDone } from "./not-done";
import { pausedAsPublic } from "./popover-model";
import { showBackup } from "./popover-state";
import { butLeftOut, leftOut } from "./sync-state";
import { useBackupStatus } from "./use-backup-status";

/** Wait after opening, so the first look never slows the first screen. */
const FIRST_MS = 4_000;
/** How often the window asks the engine whether a sync is due. */
const TICK_MS = 60_000;
/** How long the last words of a page that was left have to reach their file. */
const LEFT_MS = 1_500;
/** How soon after unsaved typing held a sync back it is tried again. */
const AGAIN_MS = 5_000;

/** Whether anything open has edits that are not saved yet (waiting, being written, or failed). */
export function hasUnsavedEdits(): boolean {
  return Object.values(useShell.getState().saveStates).some((state) => state !== "saved") || unsavedNow().length > 0;
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

type Synced = Extract<SyncAnswer, { result: "synced" }>;

/** What came in with a sync, in a sentence; null when nothing did. */
export function describeSync({ brought, copies, setAside, captured, agentsFreer }: Synced): string | null {
  if (agentsFreer) return "Settings from another computer would let agents do more here. They wait until you allow them";
  if (copies.length > 0) return `${many(copies.length, "page")} changed in the same place on two computers. Both versions are kept`;
  if (setAside.length > 0) return "Settings changed on two computers. This computer keeps its own, and the others are in the vault's folder, in .kasten/conflicts";
  const phone = captured.notes + captured.lines;
  if (phone > 0) return `${phone} captured on the go`;
  return brought > 0 ? `Brought in ${many(brought, "change")} from another computer` : null;
}

const HELD: Record<HeldWhy, string> = {
  noBackup: "Sync is not set up on this computer yet",
  manual: "Sync is set to by hand",
  lostHistory: "The backup is missing some of your history, so nothing was sent. Choose what to do first",
  unfinished: "The last sync stopped part way. Try again",
  unsavedEdits: "A page is still being saved. Try again in a moment",
  waitingHere: "Something here is still being saved. Try again in a moment",
  unrelated: "The backup is a different vault: its history shares nothing with this one, so nothing was changed",
};

function showWhatCame(answer: Synced): { label: string; run: () => void } {
  if (answer.agentsFreer) return { label: "Look", run: () => openSettingsAt({ group: "agents" }) };
  const { go } = useWorkspace.getState();
  if (answer.copies.length > 0) return { label: "Choose", run: () => void import("../clashes/open").then((m) => m.openClash(answer.copies[0])) };
  if (answer.captured.notes > 0) return { label: "Open inbox", run: () => go({ view: "inbox" }) };
  return { label: "See changes", run: () => go({ view: "history" }) };
}

/** Says what came in, with the way to it, or with Undo where all of it is lines for the journal. */
function tellCame(said: string, answer: Synced): void {
  const { toast } = useWorkspace.getState();
  const { captured, copies, setAside } = answer;
  const undo = !answer.agentsFreer && copies.length + setAside.length === 0 && captured.notes === 0 ? undoCommitted(captured.commit, { said: "Took the captured lines out of the journal. They are in the inbox" }) : undefined;
  if (undo) toast(said, undo);
  else toast(said, showWhatCame(answer));
}

/** Says what a sync came to; nothing for the quiet answers. */
export function tellLook(answer: SyncAnswer, told: { available: boolean }): void {
  const { toast, refresh } = useWorkspace.getState();
  if (answer.result === "synced") {
    told.available = false;
    const said = describeSync(answer);
    if (!said) return;
    void refresh();
    tellCame(said, answer);
  } else if (answer.result === "available") {
    if (told.available) return;
    told.available = true;
    toast("The backup has changes from another computer", { label: "Sync now", run: () => void runSync() });
  }
}

function readAgain(): void {
  void useVaultStatus.getState().refresh();
  void useBackupStatus.getState().refresh();
}

/** Syncs now, because the person asked, and always says how it went. */
export async function runSync(): Promise<void> {
  const { toast, refresh } = useWorkspace.getState();
  try {
    await writeEverythingOrStop();
    const answer = await invoke<SyncAnswer>("sync_now", { unsavedEdits: hasUnsavedEdits() });
    if (answer.result === "held") {
      if (answer.why === "lostHistory") toast(HELD.lostHistory, { failed: true, action: { label: "Choose", run: showBackup } });
      else toast(HELD[answer.why], "failed");
      return;
    }
    if (answer.result === "available") return;
    const came = describeSync(answer);
    if (came) await refresh();
    if (came) tellCame(came, answer);
    else {
      const but = butLeftOut(leftOut(useVaultStatus.getState().status, useBackupStatus.getState().status));
      toast(answer.sent > 0 ? `Synced: ${many(answer.sent, "change")} sent${but}` : `Everything is up to date${but}`, but ? { label: "Details", run: showBackup } : undefined);
    }
  } catch (err) {
    tellNotDone(err, () => void runSync());
  } finally {
    readAgain();
  }
}

/** One tick: asks whether a sync is due and, if so, makes it. Answers what it did, or null. */
export async function lookOnce(told = { available: false }): Promise<SyncAnswer | null> {
  if (!canBackUp()) return null;
  const unsavedEdits = hasUnsavedEdits();
  try {
    const due = await invoke<LookDue>("backup_look_due", { unsavedEdits });
    if (!due.due) return null;
    // Typing may have started while the engine answered: ask again, at the last moment.
    const answer = await invoke<SyncAnswer>("backup_look", { unsavedEdits: unsavedEdits || hasUnsavedEdits() });
    tellLook(answer, told);
    return answer;
  } catch {
    // Offline or the backup is away: the status says so, and a later tick tries again.
    return null;
  } finally {
    readAgain();
  }
}

/** Tells once, per run, that the backup has been failing for a while. */
export function tellFailing(failing: boolean, told: { failing: boolean }): void {
  if (!failing) {
    told.failing = false;
    return;
  }
  if (told.failing) return;
  told.failing = true;
  useWorkspace.getState().toast("Backing up has been failing for a while", { failed: true, action: { label: "Details", run: showBackup } });
}

/** Tells once, per run, that the backup is paused because its repository is public: the person decides whether it goes on. */
export function tellPublic(backup: BackupStatus | null, told: { paused: boolean }): void {
  if (!pausedAsPublic(backup)) {
    told.paused = false;
    return;
  }
  if (told.paused) return;
  told.paused = true;
  useWorkspace.getState().toast("The backup is paused, because its repository is public and anyone can read it", { failed: true, action: { label: "Choose", run: showBackup } });
}

/** Asks for a push soon after somebody typed in a page and then went elsewhere. Returns how to stop. */
function sendWhenLeft(): () => void {
  let typed = false;
  let soon: ReturnType<typeof setTimeout> | undefined;
  const stopTyping = useShell.subscribe(() => {
    typed ||= hasUnsavedEdits();
  });
  const stopMoves = useWorkspace.subscribe((state, before) => {
    if (!typed || state.layout === before.layout) return;
    typed = false;
    clearTimeout(soon);
    soon = setTimeout(
      // What was not taken now goes with the push after the next pause.
      () => void invoke("sync_soon").catch(() => {}),
      LEFT_MS,
    );
  });
  return () => {
    clearTimeout(soon);
    stopTyping();
    stopMoves();
  };
}

/** Starts syncing by itself: soon after opening, each minute it is due, when the internet is back, and a push soon after a page is left. Returns how to stop. */
export function startBackupLook(): () => void {
  if (!canBackUp()) return () => {};
  const told = { available: false };
  const failed = { failing: false };
  const paused = { paused: false };
  let again: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    clearTimeout(again);
    void lookOnce(told).then((answer) => {
      if (answer?.result === "held" && answer.why === "unsavedEdits") again = setTimeout(look, AGAIN_MS);
    });
  };
  const tick = () => {
    look();
    const state = useVaultStatus.getState().status?.backup.state;
    tellFailing(state === "failing", failed);
    // A paused backup is one that waits for the person, and only its richer status says what for.
    if (state === "unconfirmed") void useBackupStatus.getState().refresh().then(() => tellPublic(useBackupStatus.getState().status, paused));
  };
  const first = setTimeout(() => !document.hidden && tick(), FIRST_MS);
  const stopEvery = startInterval(tick, TICK_MS);
  const wanted = listen("sync-wanted", look);
  const stopLeft = sendWhenLeft();
  window.addEventListener("online", look);
  return () => {
    clearTimeout(first);
    clearTimeout(again);
    stopEvery();
    stopLeft();
    window.removeEventListener("online", look);
    // The window that listens may be gone already; then there is nothing to stop.
    void wanted.then((stop) => stop(), () => {});
  };
}
