// The vault's status (its history and backup; backup/sync-state.ts says it in
// words), and how the window keeps in step with the vault while it is open: files
// changed outside Kasten reload the list and the open page, and commits and
// pushes update the backup status.

import { create } from "zustand";

import type { VaultClient, VaultEvents, VaultStatus } from "../../lib/vault/types";
import { boardFilesChanged } from "../boards/events";
import { assetFilesChanged, bibFilesChanged, deckFilesChanged, pageFilesChanged } from "../slides/events";
import { useDecks } from "../slides/store";
import { diagramFilesChanged, useDiagrams } from "../diagrams/store";
import { openSourcesAgain, sourceFilesChanged } from "../sources/events";
import { useBoards } from "../boards/store";
import { forgetSchemas } from "../panel/properties/schemas";
import { useTags } from "../tags/store";
import { hearOtherWindows } from "./own-window";
import { forgetAhead } from "./page/ahead";
import { checkOpenPages, filesChanged, pagesMoved } from "./page/open-page";
import { startInterval } from "../../lib/use-interval";
import { onWake } from "../../lib/wake";
import { reloadLists } from "./reload";
import { applyRevision, loadRevision } from "./revision";
import { useWorkspace } from "./store";

interface StatusState {
  status: VaultStatus | null;
  /** The clock's last error (a commit or push that failed), if any. */
  error: string | null;
  refresh(): Promise<void>;
}

export const useVaultStatus = create<StatusState>()((set) => ({
  status: null,
  error: null,
  async refresh() {
    const client = useWorkspace.getState().client;
    if (!client) return set({ status: null });
    try {
      set({ status: await client.status() });
    } catch {
      // Keep the last status; the next tick tries again.
    }
  },
}));

/** The core tells of every commit, push and backup file; the status is read on this beat all the same, as a backup grows old by itself. */
const STATUS_MS = 5 * 60_000;

/** Follows the core's events and checks the status now and then; returns how to stop. */
export function startLive(client: VaultClient): () => void {
  void useVaultStatus.getState().refresh();
  void useBoards.getState().load();
  void useDecks.getState().load();
  void useDiagrams.getState().load();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waiting = new Set<string>();
  // The lists the window holds, read again, and the open pages looked at again.
  const readAgain = () => {
    forgetAhead();
    void reloadLists();
    checkOpenPages();
    openSourcesAgain();
  };
  /** `said`: a page that changed under the reader says so; what the person saved in another window needs no word. */
  const changed = (paths: string[], said: boolean): void => {
    forgetAhead(paths);
    filesChanged(paths, said);
    boardFilesChanged(paths);
    deckFilesChanged(paths);
    diagramFilesChanged(paths);
    assetFilesChanged(paths);
    bibFilesChanged(paths);
    pageFilesChanged(paths);
    sourceFilesChanged(paths);
    if (paths.some((p) => p.startsWith("tags/") && p.endsWith(".yaml"))) {
      forgetSchemas();
      void useTags.getState().load();
    }
    for (const path of paths) waiting.add(path);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const all = [...waiting];
      waiting = new Set();
      void useWorkspace.getState().filesChanged(all);
    }, 150);
  };
  const events: VaultEvents = {
    rescanned: readAgain,
    changed: (paths) => changed(paths, true),
    committed() {
      useVaultStatus.setState({ error: null });
      void useVaultStatus.getState().refresh();
    },
    error(message) {
      useVaultStatus.setState({ error: message });
    },
    revised: applyRevision,
  };
  const stop = client.watch?.(events);
  const stopHearing = hearOtherWindows((paths, moves) => {
    (client as { catchUp?(): void }).catchUp?.();
    // A page renamed or moved there goes on here in the same file: typing sent to where it was would become a second page.
    if (moves.size > 0) {
      pagesMoved(moves);
      useWorkspace.getState().followMoves(moves);
    }
    if (paths.length > 0) changed(paths, false);
    else readAgain();
  });
  loadRevision(client);
  const stopEvery = startInterval(() => void useVaultStatus.getState().refresh(), STATUS_MS);
  // After a sleep the watcher may not have reported what changed meanwhile (a sync, another computer): the core reads the vault again first (its index and the lists it keeps), then the window reads the lists and looks at the open pages again.
  const stopWake = onWake(() => {
    // A vault that cannot rescan (the preview) is read as before.
    client.rescanVault().then(readAgain, readAgain);
  });
  return () => {
    stop?.();
    stopHearing();
    stopEvery();
    stopWake();
    if (timer) clearTimeout(timer);
  };
}
