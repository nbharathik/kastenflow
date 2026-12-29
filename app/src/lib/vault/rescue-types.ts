// Putting right what a vault opened without: its history, its settings, a
// second copy of a page, and the backup of a vault whose folder was moved.

import type { DraftRule } from "./draft-rule";

/** A vault that was in another folder before, and the backup it had there. */
export interface VaultMoved {
  from: string;
  /** The folder its backup files went to. */
  folder: string | null;
  /** The backup repository. */
  remote: string | null;
}

export interface RescueOps {
  /** Sets a damaged history aside and starts a new one; the name the damaged one has now in the vault's folder. */
  startHistoryAgain(): Promise<string | null>;
  /** Sets a damaged history aside and brings back the one in the backup, or in the backup file at `file`. */
  historyFromBackup(file: string | null): Promise<string | null>;
  /** Lets the vault's `.git` folder do what it holds, on this computer; `mark` is of what the person was shown. */
  trustGitFolder(mark: string): Promise<void>;
  /** Goes on with the history without those settings and hooks, which are kept beside under another name. */
  cleanGitFolder(mark: string): Promise<void>;
  /** Writes the settings in force to the settings file again; what a damaged one held is kept beside it. */
  writeSettingsAgain(): Promise<void>;
  /** Puts the text of the copy in the place of the original, which goes to the trash; the history entry, for Undo. */
  keepCopy(copy: string, original: string): Promise<string | null>;
  /** Whether the vault's folder was moved or renamed and its backup waits for a word on it. */
  vaultMoved(): Promise<VaultMoved | null>;
  /** The answer: goes on with the backup as before, or leaves it off. */
  answerVaultMoved(goOn: boolean): Promise<void>;
}

/** What a call about a draft does, for each call of `RescueOps`. */
export const RESCUE_RULES = {
  startHistoryAgain: "pass",
  historyFromBackup: "pass",
  trustGitFolder: "pass",
  cleanGitFolder: "pass",
  writeSettingsAgain: "pass",
  keepCopy: "pass",
  vaultMoved: "pass",
  answerVaultMoved: "pass",
} as const satisfies Record<keyof RescueOps, DraftRule>;
