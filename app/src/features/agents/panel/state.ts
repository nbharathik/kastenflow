// Whether the agent settings stand at the side, and which agent they were
// opened for. By itself, since the window asks from its start while the panel
// loads when it is opened.

import { create } from "zustand";

import { usePeek } from "../../peek/store";
import { useProjectSide } from "../../projects/panel/side";

interface AgentPanelState {
  open: boolean;
  /** The agent whose badge was pressed: it stands first. */
  client: string | null;
  close(): void;
}

export const useAgentPanel = create<AgentPanelState>()((set) => ({
  open: false,
  client: null,
  close: () => set({ open: false }),
}));

/** Shows how much agents may do at the side of the view, for `client` first when one is named. One thing stands there at a time. */
export function openAgentSettings(client: string | null = null): void {
  usePeek.getState().close();
  useProjectSide.getState().close();
  useAgentPanel.setState({ open: true, client });
}
