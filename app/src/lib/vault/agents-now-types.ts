// Who is at work in the vault now, and what a person may do about each agent:
// the shapes of the window's agent commands (app/src-tauri/src/commands/
// agents_now.rs). An agent is known by the name it gives itself, which nothing
// proves, so what is set for a name holds for whoever uses it.

import type { AgentMode } from "./agent-mode-types";
import type { Undone } from "./agent-types";
import type { DraftRule } from "./draft-rule";

/** `paused`: it may read, and its changes are refused. `off`: everything is refused. */
export type AgentAccess = "on" | "paused" | "off";

/** One agent: a live connection, or a session that did something lately. */
export interface AgentNow {
  key: string;
  /** The agent's own word for itself. */
  client: string;
  /** `history`: it is not connected, and is listed so that it can be let in again. */
  via: "app" | "mcp" | "terminal" | "history";
  state: "working" | "connected" | "idle";
  /** What it does, or did last, in plain words; never text of a note. `at` is in milliseconds since the Unix epoch, as all times here. */
  doing: { words: string; path: string | null; at: number } | null;
  /** Null until its first change. */
  session: string | null;
  started: number;
  lastSeen: number;
  project: string | null;
  /** What holds for it now: the stricter of the vault's (or project's) mode and its own. */
  mode: AgentMode;
  ownMode: "review" | null;
  access: AgentAccess;
  trustedUntil: number | null;
  /** Its proposals that wait for the person. */
  waiting: number;
  changes: number;
  pages: string[];
  undone: boolean;
}

export interface AgentsNow {
  /** Those at work first, then the newest. */
  agents: AgentNow[];
  /** Pages more than one agent is on. */
  together: { path: string; clients: string[] }[];
}

/** What came of undoing one page of a session. */
export interface UndonePage extends Undone {
  /** Changes left as they are, because they changed other pages too. */
  together: number;
}

/** Whether the app's own server for agents answers. */
export interface ServerTest {
  ok: boolean;
  tools: number;
  message: string;
}

export interface AgentsNowOps {
  /** The agents connected now, and those that did something since `since` (milliseconds since the Unix epoch). */
  agentsNow(since: number): Promise<AgentsNow>;
  setAgentAccess(client: string, access: AgentAccess): Promise<void>;
  /** `review` holds this agent back further than the vault does; null takes that away. */
  setAgentOwnMode(client: string, mode: "review" | null): Promise<void>;
  /** Takes back what `trustSession` gave. */
  untrustSession(session: string): Promise<void>;
  /** Undoes what a session did to one page, newest first, and leaves the rest of its work. */
  undoSessionPage(session: string, path: string): Promise<UndonePage>;
  /** Starts the server an agent would start, asks it for its tools, and stops it. */
  testAgentServer(): Promise<ServerTest>;
}

/** What a call about a draft does, for each call of `AgentsNowOps`. */
export const AGENTS_NOW_RULES = {
  agentsNow: "pass",
  setAgentAccess: "pass",
  setAgentOwnMode: "pass",
  untrustSession: "pass",
  undoSessionPage: "pass",
  testAgentServer: "pass",
} as const satisfies Record<keyof AgentsNowOps, DraftRule>;
