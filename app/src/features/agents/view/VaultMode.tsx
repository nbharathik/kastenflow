// The vault's own mode, small at the end of the sentence: the same choice as in Settings.

import { useEffect } from "react";

import { AGENT_MODES, type AgentMode } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { MODE_NAMES, MODE_SENTENCES, untilWords } from "../policy";
import { modeToast, useAgentMode } from "../store";
import { useAgentsNow } from "../now";

export function VaultMode() {
  const client = useWorkspace((s) => s.client);
  const view = useAgentMode((s) => s.view);
  useEffect(() => {
    void useAgentMode.getState().load();
  }, [client]);

  const pick = async (mode: AgentMode) => {
    if (!(await useAgentMode.getState().setMode(mode))) return;
    const now = useAgentMode.getState().view;
    if (now) useWorkspace.getState().toast(modeToast(now));
    // Each agent's own mode follows it.
    void useAgentsNow.getState().refresh();
  };
  if (!view) return null;
  return (
    <span className="kasten-agents-mode">
      <span aria-hidden="true">Mode{view.active === "autonomous" && `, ${untilWords(view.until, Date.now())}`}</span>
      <select className="ui-btn ui-dropdown" aria-label="How much agents may do" title={MODE_SENTENCES[view.active]} value={view.active} onChange={(e) => void pick(e.target.value as AgentMode)}>
        {AGENT_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {MODE_NAMES[mode]}
          </option>
        ))}
      </select>
    </span>
  );
}
