// Which of the questions about a vault that needs putting right is open: which
// of two versions of a page to keep, what changed while the app was closed,
// and whether the backup goes on after the vault's folder was moved. The
// dialogs load when one is asked for (RescueOverlays.tsx).

import { create } from "zustand";

import type { ActivityFacts, SecondCopy, WhileAway } from "../../lib/vault/health-types";
import type { VaultMoved } from "../../lib/vault/rescue-types";
import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";

export type Asking = { kind: "copy"; copy: SecondCopy } | { kind: "away"; away: WhileAway } | { kind: "moved"; moved: VaultMoved };

interface RescueState {
  asking: Asking | null;
  ask(asking: Asking): void;
  close(): void;
}

export const useRescue = create<RescueState>()((set) => ({
  asking: null,
  ask: (asking) => set({ asking }),
  close: () => set({ asking: null }),
}));

const outside = (files: number) => `${files} ${files === 1 ? "file" : "files"} changed outside the app`;

/** The entry already told: once for each. */
let told: string | null = null;

/** Says once what changed while the app was closed, and offers a look at it. */
export function tellAway({ away }: Pick<ActivityFacts, "away">): void {
  if (!away || away.commit === told) return;
  told = away.commit;
  useWorkspace.getState().toast(outside(away.files), { label: "Compare", run: () => useRescue.getState().ask({ kind: "away", away }) });
}

/** Asks whether the backup goes on, when the vault's folder was moved or renamed. */
export async function askAboutMove(client: Pick<VaultClient, "vaultMoved">): Promise<void> {
  const moved = await client.vaultMoved().catch(() => null);
  if (moved) useRescue.getState().ask({ kind: "moved", moved });
}
