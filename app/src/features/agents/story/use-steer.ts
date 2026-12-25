// Taking back what a session did: one change, one page, or all of it. Each is a
// new commit, so it can itself be undone, which the notice after it offers.

import { useState } from "react";

import type { Undone, UndonePage, VaultClient } from "../../../lib/vault/types";
import { boardFilesChanged } from "../../boards/events";
import { diagramFilesChanged } from "../../diagrams/store";
import { undoChanges, undoTheUndo } from "../../review/session-undo";
import { message, useReview } from "../../review/store";
import type { Outcome } from "../../review/UndoOutcome";
import { count } from "../../review/words";
import { deckFilesChanged } from "../../slides/events";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";

/** What an undo is of: `all`, a page's path, or a change's key. */
export type Target = string;
export const ALL: Target = "*";

export interface Steer {
  /** What is being undone. */
  busy: Target | null;
  /** An undo that stopped, did not run, or left something: where, and what it says. */
  outcome: { at: Target; said: Outcome; together: number } | null;
  undoAll(): Promise<void>;
  undoPage(path: string, title: string): Promise<void>;
  /** Single commits, whole, with every page they changed. Newest first. */
  undoCommits(at: Target, ids: readonly string[], title: string): Promise<void>;
}

/** Lists and open boards, decks and diagrams take in what an undo wrote. */
async function tell(paths: string[]): Promise<void> {
  boardFilesChanged(paths);
  deckFilesChanged(paths);
  diagramFilesChanged(paths);
  await reloadLists();
  void useReview.getState().refresh();
}

export function useSteer(session: string, client: string, paths: () => string[], after: () => Promise<void>): Steer {
  const [busy, setBusy] = useState<Target | null>(null);
  const [outcome, setOutcome] = useState<Steer["outcome"]>(null);

  /** Puts back what an undo took: from its notice, which outlives the view. */
  const putBack = async (vault: VaultClient, reverted: readonly string[], touched: string[]) => {
    const { toast } = useWorkspace.getState();
    if (useWorkspace.getState().client !== vault) return;
    try {
      const { conflict } = await undoTheUndo(vault, reverted);
      if (conflict) toast(`Not all of it could be put back: ${conflict.path} changed since`, "failed");
      else toast(`Put back what ${client} changed`);
    } catch (err) {
      toast(message(err), "failed");
    }
    await tell(touched);
    await after();
  };

  const run = async (at: Target, act: (vault: VaultClient) => Promise<Undone | UndonePage>, where: string) => {
    const { client: vault, toast } = useWorkspace.getState();
    if (!vault || busy !== null) return;
    setBusy(at);
    setOutcome(null);
    const touched = paths();
    try {
      const said = await act(vault);
      const together = "together" in said ? said.together : 0;
      // All of it done is said by the notice alone; anything else stays in sight, where it was asked for.
      if (said.conflict || together > 0 || at === ALL) setOutcome({ at, said, together });
      if (said.reverted.length > 0) toast(`Undid ${count(said.reverted.length, "change")}${where}`, { label: "Undo the undo", run: () => void putBack(vault, said.reverted, touched) });
    } catch (err) {
      setOutcome({ at, said: { error: message(err) }, together: 0 });
    }
    setBusy(null);
    await tell(touched);
    await after();
  };

  return {
    busy,
    outcome,
    undoAll: () => run(ALL, (vault) => vault.undoSession(session), ` by ${client}`),
    undoPage: (path, title) => run(path, (vault) => vault.undoSessionPage(session, path), ` in “${title}”`),
    undoCommits: (at, ids, title) => run(at, (vault) => undoChanges(vault, ids), ` in “${title}”`),
  };
}
