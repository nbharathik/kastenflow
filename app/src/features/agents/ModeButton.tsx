// The rule that holds for all agents, in the bar of a view that is about them
// (Review, Agents): its name, and a press for the panel that changes it.

import { useEffect } from "react";

import { Button } from "../../ui/Button";
import { useWorkspace } from "../workspace/store";
import { openAgentSettings, useAgentPanel } from "./panel/state";
import { MODE_ICONS, MODE_NAMES } from "./policy";
import { useAgentMode } from "./store";

export function ModeButton() {
  const client = useWorkspace((s) => s.client);
  const view = useAgentMode((s) => s.view);
  const open = useAgentPanel((s) => s.open);
  useEffect(() => {
    void useAgentMode.getState().load();
  }, [client]);
  if (!view) return null;
  return (
    <Button tone="quiet" icon={MODE_ICONS[view.active]} aria-pressed={open} aria-description="Opens the agent settings at the side" onClick={() => (open ? useAgentPanel.getState().close() : openAgentSettings())}>
      Agents: {MODE_NAMES[view.active]}
    </Button>
  );
}
