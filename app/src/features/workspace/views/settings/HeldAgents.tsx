// Settings from another computer, or from a restored backup, that let agents do more than here: they wait
// until a person allows them on this computer. The settings from before hold meanwhile.

import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";

import type { AgentPolicyView } from "../../../../lib/vault/types";
import { Button } from "../../../../ui/Button";
import { useAgentMode } from "../../../agents/store";
import { useWorkspace } from "../../store";
import { Note } from "./parts";

export function HeldAgents({ waiting }: { waiting: string[] }) {
  const [busy, setBusy] = useState(false);
  if (waiting.length === 0) return null;

  const allow = async () => {
    const { toast } = useWorkspace.getState();
    setBusy(true);
    try {
      const view = await invoke<AgentPolicyView>("allow_agents_waiting");
      useAgentMode.setState({ view, error: null });
      toast("Allowed on this computer");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Note tone="warning">
      <p>Settings from another computer would let agents do more here. Until you allow them, this computer keeps the ones from before.</p>
      <ul className="my-1 list-disc ps-5 text-ink">
        {waiting.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <Button size="sm" disabled={busy} onClick={() => void allow()}>
        Allow on this computer
      </Button>
    </Note>
  );
}
