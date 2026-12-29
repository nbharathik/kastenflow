import type { AgentNow } from "../../../lib/vault/types";

/** An agent for tests: a connected Claude Code that changed nothing. */
export const someAgent = (over: Partial<AgentNow>): AgentNow => ({
  key: "a",
  client: "claude-code",
  via: "mcp",
  state: "connected",
  doing: null,
  session: "S1",
  started: 1000,
  lastSeen: 2000,
  project: null,
  mode: "balanced",
  ownMode: null,
  access: "on",
  trustedUntil: null,
  waiting: 0,
  changes: 0,
  pages: [],
  undone: false,
  ...over,
});
