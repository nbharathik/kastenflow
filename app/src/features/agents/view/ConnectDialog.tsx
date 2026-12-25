// Connecting an agent: one button for each program known on this computer,
// and a test that KastenFlow answers. The rest (other programs, by hand) is in Settings.

import { useId, useState } from "react";

import { inTauri } from "../../../lib/api";
import type { ServerTest } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Modal } from "../../../ui/Modal";
import { Words } from "../../../ui/Words";
import { message } from "../../review/store";
import { count } from "../../review/words";
import { useWorkspace } from "../../workspace/store";
import { ConnectApps } from "../../workspace/views/settings/ConnectApps";
import { openSettingsAt } from "../../workspace/views/settings/jump";

/** What a test came to, in plain words. */
export const testWords = (test: ServerTest): string => (test.ok ? `It works. An agent finds ${count(test.tools, "tool")} here.` : `It does not answer. ${test.message}`);

export function ConnectDialog({ onClose }: { onClose(): void }) {
  const id = useId();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ServerTest | null>(null);

  const test = async () => {
    const client = useWorkspace.getState().client;
    if (!client) return;
    setTesting(true);
    setResult(null);
    try {
      setResult(await client.testAgentServer());
    } catch (err) {
      setResult({ ok: false, tools: 0, message: message(err) });
    }
    setTesting(false);
  };

  return (
    <Modal labelledBy={id} onClose={onClose} className="ui-dialog kasten-agent-connect">
      <h2 id={id} className="ui-dialog-title">
        Connect an agent
      </h2>
      <div className="ui-dialog-body">
        {inTauri() ? (
          <>
            <p>Pick a program. It can then read this vault and make changes, as far as you let it. Start it again afterwards.</p>
            <ConnectApps />
          </>
        ) : (
          <p>Programs on this computer are connected in the desktop app.</p>
        )}
        <div className="kasten-agent-test">
          <Button size="sm" disabled={testing} onClick={() => void test()}>
            <Words room="Testing…">{testing ? "Testing…" : "Test"}</Words>
          </Button>
          <p role="status" data-ok={result?.ok}>
            {result ? (
              <>
                <Icon name={result.ok ? "check" : "alert"} className="size-4" />
                <span>{testWords(result)}</span>
              </>
            ) : (
              <span>{testing ? "Starting it as an agent would…" : "See whether KastenFlow answers an agent."}</span>
            )}
          </p>
        </div>
      </div>
      <footer className="ui-dialog-foot">
        <Button
          tone="quiet"
          className="mr-auto"
          onClick={() => {
            onClose();
            openSettingsAt({ group: "agents", row: "agents.cli" });
          }}
        >
          More in Settings
        </Button>
        <Button onClick={onClose}>Done</Button>
      </footer>
    </Modal>
  );
}
