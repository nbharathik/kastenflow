// What the terminal and the app say to each other. The app's side is in
// src-tauri/src/terminal; the sessions are the core's (kasten-core, guard).

/** What a terminal runs: an agent's own program, or the person's shell. */
export type TerminalKind = "claude-code" | "codex" | "shell";

export interface TerminalAgent {
  id: TerminalKind;
  label: string;
  found: boolean;
  /** How to get it on this computer: one command to run, and the page that explains it. */
  install: string;
  docs: string;
}

export interface TerminalInfo {
  agents: TerminalAgent[];
  /** The person said yes to agents working in this vault. */
  agreed: boolean;
  /** The files for agents: `missing`, `outdated` or `ready`. */
  files: GuardFileState;
  /** Without history nothing can be taken back, so no agent starts. */
  history: boolean;
  /** Files history does not hold (ignored or too big), which cannot be brought back. */
  leftOut: number;
  /** The page at GitHub where the backup's branch is protected, when the backup is there. */
  protectUrl: string | null;
  /** What the vault itself starts or sets for agents, beside KastenFlow's part. */
  starts: ForeignSetting[];
  /** Stands for all of that; the yes is given for it. */
  mark: string;
}

export interface ForeignSetting {
  path: string;
  /** Where it stands in the file, such as `hooks.PreToolUse`. */
  setting: string;
  text: string;
}

export type GuardFileState = "missing" | "outdated" | "ready" | "unreadable";

export interface GuardFile {
  path: string;
  about: string;
  state: GuardFileState;
  before: string | null;
  after: string;
}

/** A terminal that was started. */
export interface Opened {
  id: string;
  /** The session that is watched; null for a vault without history. */
  session: string | null;
}

export interface GuardSession {
  id: string;
  /** `claude-code`, `codex` or `shell`. */
  client: string;
  started: number;
  ended: number | null;
  cutShort: boolean;
  before: string;
  after: string | null;
  copy: string | null;
  copySettled: boolean;
  kept: string[];
  historyMended: number;
}

export type FileWhat = "added" | "edited" | "deleted" | "moved";

export interface TouchedFile {
  path: string;
  title: string;
  what: FileWhat;
  from: string | null;
}

export interface GuardChange {
  commit: string;
  time: number;
  /** Through KastenFlow's tools, straight in the files, or put back by the app. */
  kind: "tool" | "outside" | "putBack";
  summary: string;
  files: TouchedFile[];
  undone: boolean;
  kept: boolean;
  /** Another agent worked at the same time; "Undo all" leaves it. */
  shared: boolean;
}

export interface GuardReport {
  session: GuardSession;
  changes: GuardChange[];
  count: number;
  toLookAt: number;
  waiting: number;
}

export interface UndoConflict {
  commit: string;
  summary: string;
  path: string;
  detail: string;
}

export interface GuardUndone {
  reverted: string[];
  conflicts: UndoConflict[];
}

export interface CopyChange {
  path: string;
  title: string;
  what: FileWhat;
  before: string | null;
  after: string | null;
  conflict: boolean;
  /** KastenFlow's own settings and the agent's are never taken over. */
  refused: boolean;
}

export type CopyPick = "agent" | "mine";

export interface CopyReport {
  session: GuardSession;
  changes: CopyChange[];
}
