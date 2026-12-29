// Settings → AI agents → Connect an app: one button per app connects it to this vault. Claude Code is set up with its own
// command; the others get KastenFlow's entry in their MCP settings file, after the person has seen which file. Disconnect takes
// the entry out again and leaves the rest of the file. The desktop
// app does the work (`mcp_setup_*`); the browser preview shows nothing here.

import { useCallback, useEffect, useRef, useState } from "react";

import { mcpSetupConnect, mcpSetupDisconnect, mcpSetupStatus, type SetupApp } from "../../../../lib/api";
import { Button } from "../../../../ui/Button";
import { Wait } from "../../../../ui/Wait";
import { useWorkspace } from "../../store";
import { Row } from "./parts";

const STATE_WORDS: Record<SetupApp["state"], string> = {
  missing: "Not on this computer",
  ready: "Not connected",
  connected: "Connected to this vault",
  other: "Connected to another vault, or an older copy of KastenFlow",
};

export function ConnectApps() {
  const toast = useWorkspace((s) => s.toast);
  const [apps, setApps] = useState<SetupApp[] | null>(null);
  /** The app whose file is about to be written, waiting for a yes. */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [failed, setFailed] = useState<string | null>(null);
  /** The newest question asked: an older answer that comes back later (the first one is slow) is ignored. */
  const asked = useRef(0);

  const load = useCallback(() => {
    const mine = ++asked.current;
    mcpSetupStatus().then(
      (list) => {
        if (mine !== asked.current) return;
        setFailed(null);
        setApps(list);
      },
      (err: unknown) => {
        if (mine === asked.current) setFailed(err instanceof Error ? err.message : String(err));
      },
    );
  }, []);
  useEffect(load, [load]);

  const change = async (app: SetupApp, how: (id: string) => Promise<string>) => {
    setAsking(null);
    setBusy(app.id);
    try {
      toast(await how(app.id));
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    } finally {
      setBusy(null);
      load();
    }
  };

  return (
    <Row id="agents.connect" stacked>
      {failed !== null && apps === null ? (
        <div className="flex items-center gap-2 text-13 text-muted" role="alert">
          <span>{failed}</span>
          <Button size="sm" onClick={load}>
            Try again
          </Button>
        </div>
      ) : apps === null ? (
        <Wait label="Looking for the apps on this computer" />
      ) : (
        <ul className="kasten-connect-list" aria-label="Apps to connect">
          {apps.map((app) => (
            <li key={app.id} className="kasten-connect-app" data-state={app.state}>
              <div className="kasten-connect-text">
                <span className="kasten-connect-name">{app.label}</span>
                <span className="kasten-connect-state" role="status">{asking === app.id ? `KastenFlow will add its entry to ${app.path ?? "the app's settings"}.` : STATE_WORDS[app.state]}</span>
              </div>
              {app.state !== "missing" &&
                (asking === app.id ? (
                  <div className="flex gap-1.5">
                    <Button size="sm" tone="primary" onClick={() => void change(app, mcpSetupConnect)}>
                      Connect
                    </Button>
                    <Button size="sm" autoFocus onClick={() => setAsking(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    {app.state !== "ready" && (
                      <Button size="sm" disabled={busy !== null} aria-label={`Disconnect ${app.label}`} onClick={() => void change(app, mcpSetupDisconnect)}>
                        Disconnect
                      </Button>
                    )}
                    <Button
                      size="sm"
                      {...(app.state === "connected" ? { icon: "check" as const } : {})}
                      disabled={busy !== null}
                      // Claude Code is set up by its own command; a file is shown first.
                      onClick={() => (app.id === "claude-code" ? void change(app, mcpSetupConnect) : setAsking(app.id))}
                    >
                      {busy === app.id ? "Working…" : app.state === "connected" ? "Connect again" : app.state === "other" ? "Switch to this vault" : "Connect"}
                    </Button>
                  </div>
                ))}
            </li>
          ))}
        </ul>
      )}
    </Row>
  );
}
