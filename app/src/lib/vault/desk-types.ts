// The person's own arrangement of a vault, kept in the vault so that each of
// their computers has the same: favourites, pins, project order, tab sets.

import { invoke } from "@tauri-apps/api/core";

import type { DraftRule } from "./draft-rule";

/** The lists as the file has them; the window reads each entry before it uses it. */
export type DeskLists = Record<string, unknown>;

export interface DeskOps {
  /** The vault's name on this computer, which stays when its folder is moved; null for a preview. */
  vaultId(): Promise<string | null>;
  /** Brings the window's lists together with the vault's: `was` is what the window had from here last. Null for a preview, which keeps none. */
  joinDesk(was: DeskLists, now: DeskLists): Promise<DeskLists | null>;
}

/** What a call about a draft does, for each call of `DeskOps`. */
export const DESK_RULES = { vaultId: "pass", joinDesk: "pass" } as const satisfies Record<keyof DeskOps, DraftRule>;

export const tauriDesk: DeskOps = {
  vaultId: () => invoke<string>("vault_id"),
  joinDesk: (was, now) => invoke<DeskLists>("join_desk", { was, now }),
};
