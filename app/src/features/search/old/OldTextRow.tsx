// Settings → Privacy and safety → History: whether old versions can be
// searched. The choice is the vault's on this computer, kept beside its index.

import { useEffect, useState } from "react";

import type { OldTextState } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { Switch } from "../../workspace/views/settings/parts";

export function OldTextRow() {
  const client = useWorkspace((s) => s.client);
  const [state, setState] = useState<OldTextState | null>(null);
  useEffect(() => {
    let live = true;
    client?.oldTextState().then(
      (now) => live && setState(now),
      // The switch shows how it starts; turning it says what is wrong.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client]);
  const change = async (on: boolean) => {
    try {
      setState((await client?.setOldText(on)) ?? null);
    } catch (err) {
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };
  return <Switch id="history.oldText" usual checked={state?.on ?? true} onChange={(on) => void change(on)} />;
}
