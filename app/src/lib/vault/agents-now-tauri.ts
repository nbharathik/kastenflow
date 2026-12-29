// The agents at work through Tauri commands, each a one-to-one wrapper over a
// kasten-core op (app/src-tauri/src/commands/agents_now.rs).

import { invoke } from "@tauri-apps/api/core";

import type { AgentsNow, AgentsNowOps, ServerTest, UndonePage } from "./agents-now-types";

export const tauriAgentsNow: AgentsNowOps = {
  agentsNow: (since) => invoke<AgentsNow>("agents_now", { since }),
  setAgentAccess: (client, access) => invoke<void>("set_agent_access", { client, access }),
  setAgentOwnMode: (client, mode) => invoke<void>("set_agent_own_mode", { client, mode }),
  untrustSession: (session) => invoke<void>("untrust_session", { session }),
  undoSessionPage: (session, path) => invoke<UndonePage>("undo_session_page", { session, path }),
  testAgentServer: () => invoke<ServerTest>("test_agent_server"),
};
