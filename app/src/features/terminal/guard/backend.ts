// What the guardrails ask of the app. The terminal's backend has more; this
// is the part the person's side of the guardrails needs, so a test can stand in for it.

import type { CopyPick, CopyReport, GuardFile, GuardReport, GuardSession, GuardUndone, TerminalInfo } from "../types";

export interface GuardBackend {
  info(): Promise<TerminalInfo>;
  /** The files for agents as they are and as they would be. */
  guardPreview(): Promise<GuardFile[]>;
  /** Writes them, and remembers the yes for this vault with `seen`, the mark of what it was shown to start itself. */
  agree(seen?: string): Promise<unknown>;
  /** Takes KastenFlow's part out of them again. */
  guardRemove(): Promise<unknown>;
  sessions(): Promise<GuardSession[]>;
  report(session: string): Promise<GuardReport>;
  undoAll(session: string): Promise<GuardUndone>;
  keep(session: string, commits: string[]): Promise<unknown>;
  copyReport(session: string): Promise<CopyReport>;
  /** The commit that brought them in; null when nothing had to change. */
  copyApply(session: string, picks: Record<string, CopyPick>): Promise<string | null>;
  copyDiscard(session: string): Promise<unknown>;
  /** Tells when something about a session changed; returns how to stop. */
  onSession(listener: () => void): () => void;
}
