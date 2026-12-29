// Settings, Backup and sync, "GitHub sync": the repository this vault syncs
// with, who is signed in, how the last sync went, and the buttons for it. Not
// set up, it is one line with the button that opens the guided setup.

import { useState } from "react";

import { openUrl } from "../../lib/api";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Words } from "../../ui/Words";
import { useVaultStatus } from "../workspace/status";
import { githubPage } from "./back-up-now";
import { LostHistoryChoice } from "./LostHistoryChoice";
import { runSync } from "./look";
import { openWizard } from "./open-wizard";
import { httpsOrigin } from "./parts";
import { PublicChoice } from "./PublicChoice";
import { SignInDialog } from "./SignInDialog";
import { DOT } from "./StatusButton";
import { runSyncAction } from "./sync-actions";
import type { SyncState } from "./sync-state";
import { testConnection, type Tested } from "./test-connection";
import { useBackupStatus } from "./use-backup-status";
import { useGitHubAccount } from "./use-github-account";
import { useSyncState } from "./use-sync-state";

import "./backup.css";

/** The repository as people call it: `owner/name`, or the address without its beginning. */
const nameOf = (remote: string): string => (githubPage(remote) ?? remote).replace(/^https:\/\/(github\.com\/)?/, "").replace(/\.git$/, "");

function NotSetUp({ sync }: { sync: SyncState | null }) {
  return (
    <div className="kasten-sync">
      <div className="kasten-sync-line">
        <p className="kasten-sync-lead">Keep this vault the same on all your computers, with a private copy on GitHub.</p>
        {sync?.action?.id === "history" ? (
          <Button size="sm" onClick={() => void runSyncAction("history")}>
            Turn on history first
          </Button>
        ) : (
          <Button size="sm" tone="primary" onClick={() => void openWizard("github")}>
            Set up GitHub sync
          </Button>
        )}
      </div>
    </div>
  );
}

const TONE = { ok: "text-success", warning: "text-warning", failing: "text-danger" } as const;

function SetUp({ remote, sync }: { remote: string; sync: SyncState }) {
  const [busy, setBusy] = useState<"sync" | "test" | "action" | null>(null);
  const [tested, setTested] = useState<Tested | null>(null);
  const visibility = useBackupStatus((s) => s.status?.visibility);
  const { account, code, start, cancel } = useGitHubAccount(() => void run("sync", runSync));
  const page = githubPage(remote);
  // A web address has a page to open; an SSH one only on GitHub, where it signs in with a key and not with this account.
  const byAccount = page !== null && httpsOrigin(remote) !== null;
  const link = page ?? (httpsOrigin(remote) ? remote.replace(/\.git$/, "") : null);

  const run = async (what: "sync" | "test" | "action", job: () => Promise<unknown>) => {
    setBusy(what);
    if (what !== "action") setTested(null);
    try {
      await job();
    } finally {
      setBusy(null);
      void useVaultStatus.getState().refresh();
      void useBackupStatus.getState().refresh();
    }
  };
  const signIn = () => (account?.canSignIn === false ? openWizard("github") : start());
  const { action } = sync;
  const running = busy === "sync" || sync.state === "syncing";
  const choosing = action?.id === "publicRepo" || action?.id === "lostHistory";
  // An address nobody said yes to on this computer is not asked anything.
  const confirmed = action?.id !== "confirm";
  const signedOut = byAccount && account !== null && !account.signedIn;
  const facts = [
    byAccount && account ? (account.signedIn ? `Signed in as ${account.login ?? "you"}` : "Nobody is signed in to GitHub here") : null,
    visibility === "private" ? "Private" : visibility === "public" ? "Public" : null,
  ].filter(Boolean);

  return (
    <div className="kasten-sync">
      <div className="kasten-sync-line">
        {link ? (
          <button type="button" className="kasten-sync-repo is-link" title={`Open ${nameOf(remote)} in your browser`} onClick={() => void openUrl(link)}>
            <span>{nameOf(remote)}</span>
            <Icon name="external" className="size-3.5 shrink-0" />
          </button>
        ) : (
          <span className="kasten-sync-repo">{nameOf(remote)}</span>
        )}
        {facts.length > 0 && <span className="kasten-sync-facts">{facts.join(" · ")}</span>}
      </div>
      <div role="status" className="kasten-sync-state" data-state={sync.state}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[sync.tone]} ${running ? "animate-pulse motion-reduce:animate-none" : ""}`} />
        <p>
          <strong>{sync.label}</strong>
          {!choosing && sync.detail && <span className="kasten-sync-detail"> {sync.detail}</span>}
        </p>
      </div>
      {action?.id === "publicRepo" && <PublicChoice remote={remote} />}
      {action?.id === "lostHistory" && <LostHistoryChoice />}
      <div className="kasten-sync-buttons">
        {action && !choosing && action.id !== "sync" && (
          <Button size="sm" tone="primary" disabled={busy !== null} onClick={() => void (action.id === "signIn" ? signIn() : run("action", () => runSyncAction(action.id)))}>
            {action.label}
          </Button>
        )}
        {confirmed && !choosing && (
          <Button size="sm" tone={action && action.id !== "sync" ? "secondary" : "primary"} disabled={busy !== null || running} onClick={() => void run("sync", runSync)}>
            <Words room="Syncing…">{running ? "Syncing…" : "Sync now"}</Words>
          </Button>
        )}
        {signedOut && action?.id !== "signIn" && (
          <Button size="sm" onClick={() => void signIn()}>
            Sign in
          </Button>
        )}
        {confirmed && (
          <Button size="sm" disabled={busy !== null} onClick={() => void run("test", async () => setTested(await testConnection(remote)))}>
            <Words room="Test connection">{busy === "test" ? "Testing…" : "Test connection"}</Words>
          </Button>
        )}
        <Button size="sm" tone="quiet" onClick={() => void openWizard("github")}>
          Change…
        </Button>
      </div>
      <p role="status" className={`kasten-sync-tested ${tested ? TONE[tested.tone] : ""}`}>
        {tested?.text}
      </p>
      {code && <SignInDialog code={code} onCancel={cancel} />}
    </div>
  );
}

export function SyncCard() {
  const remote = useVaultStatus((s) => s.status?.remote ?? null);
  const sync = useSyncState();
  if (sync && remote && sync.state !== "off") return <SetUp key={remote} remote={remote} sync={sync} />;
  return <NotSetUp sync={sync} />;
}
