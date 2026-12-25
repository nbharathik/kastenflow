// The vault's status (its history and backup; backup/sync-state.ts says it in
// words), and how the window keeps in step with the vault while it is open: files
// changed outside Kasten reload the list and the open page, and commits and
// pushes update the backup status.

import { create } from "zustand";

import type { VaultClient, VaultStatus } from "../../lib/vault/types";
import { boardFilesChanged } from "../boards/events";
import { assetFilesChanged, bibFilesChanged, deckFilesChanged, pageFilesChanged } from "../slides/events";
import { useDecks } from "../slides/store";
import { diagramFilesChanged, useDiagrams } from "../diagrams/store";
import { sourceFilesChanged } from "../sources/events";
import { useBoards } from "../boards/store";
import { forgetSchemas } from "../panel/properties/schemas";
import { useTags } from "../tags/store";
import { forgetAhead } from "./page/ahead";
import { checkOpenPages, filesChanged } from "./page/open-page";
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

/** Follows the core's events and checks the status each minute; returns how to stop. */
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
  };
  const stop = client.watch?.({
    rescanned: readAgain,
    changed(paths) {
      forgetAhead(paths);
      filesChanged(paths);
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
        const changed = [...waiting];
        waiting = new Set();
        void useWorkspace.getState().filesChanged(changed);
      }, 150);
    },
    committed() {
      useVaultStatus.setState({ error: null });
      void useVaultStatus.getState().refresh();
    },
    error(message) {
      useVaultStatus.setState({ error: message });
    },
    revised: applyRevision,
  });
  loadRevision(client);
  const stopEvery = startInterval(() => void useVaultStatus.getState().refresh(), 60_000);
  // After a sleep the watcher may not have reported what changed meanwhile (a sync, another computer): the core reads the vault again first (its index and the lists it keeps), then the window reads the lists and looks at the open pages again.
  const stopWake = onWake(() => {
    // A vault that cannot rescan (the preview) is read as before.
    client.rescanVault().then(readAgain, readAgain);
  });
  return () => {
    stop?.();
    stopEvery();
    stopWake();
    if (timer) clearTimeout(timer);
  };
}
