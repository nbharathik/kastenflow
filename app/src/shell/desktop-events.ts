// What the desktop app's other parts tell the main window: the quick
// capture window saved something, the tray asked for Get latest or backed up,
// or a to-do is due.

import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";

import { runGetLatest } from "../features/backup/latest";
import { showBackup } from "../features/backup/popover-state";
import { useBackupStatus } from "../features/backup/use-backup-status";
import { takeReminders } from "../features/reminders/store";
import { useVaultStatus } from "../features/workspace/status";
import { useWorkspace } from "../features/workspace/store";
import { inTauri } from "../lib/api";

interface Captured {
  path: string;
  title: string;
  place: string;
  /** It is to be opened at once, to go on writing. */
  open?: boolean;
}

/** How "Back up now" in the tray went. `settle`: there is something only the person can decide, and the window was brought forward for it. */
interface BackedUp {
  words: string;
  ok: boolean;
  settle: boolean;
}

/** Says how the tray's backup went, and shows what there is to decide. */
export function backedUp({ words, ok, settle }: BackedUp): void {
  useWorkspace.getState().toast(words, ok ? undefined : "failed");
  void useVaultStatus.getState().refresh();
  void useBackupStatus.getState().refresh();
  if (settle) showBackup();
}

/** Shows what was kept, with a way to open it, or opens it. */
export function captured(item: Captured): void {
  const { filesChanged, toast, openPath } = useWorkspace.getState();
  const listed = filesChanged([item.path]);
  if (item.open) return void Promise.resolve(listed).then(() => openPath(item.path));
  toast(`Saved to ${item.place}`, { label: "Open", run: () => openPath(item.path) });
}

export function useDesktopEvents(): void {
  useEffect(() => {
    if (!inTauri()) return;
    // Nothing is lost when this fails: the next news brings it.
    const reminders = () => void takeReminders().catch(() => {});
    const stops = [
      listen<Captured>("kasten://captured", (e) => captured(e.payload)),
      listen("kasten://get-latest", () => void runGetLatest()),
      listen<BackedUp>("kasten://backed-up", (e) => backedUp(e.payload)),
      // A paper the browser extension found: the form to check it opens (it loads only now).
      listen("kasten://paper-draft", (e) => void import("../features/references/from-extension").then((m) => m.paperFromExtension(e.payload))),
      listen("kasten://reminders", reminders),
    ];
    // What came due before the window listened.
    reminders();
    return () => stops.forEach((stop) => void stop.then((fn) => fn(), () => {}));
  }, []);
}
