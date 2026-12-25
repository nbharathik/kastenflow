// Agent sessions, newest first. Each opens into what it did, page by page
// (SessionStory, which undoes and keeps), with "Trust for an hour", which lifts
// the soft limits but not the refusals, and "Stop trusting", which ends that.

import { useEffect, useRef, useState } from "react";

import { useFoldGlide } from "../../lib/fold-glide";
import { useNews } from "../../lib/use-kept";
import type { Checkpoint, CommitInfo, SessionInfo, VaultClient } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { showAgent } from "../agents/show";
import { SessionStory } from "../agents/story/SessionStory";
import { useWorkspace } from "../workspace/store";
import { clock, sessionSpan } from "./group";
import { RestorePoints } from "./RestorePoints";
import { message, useReview } from "./store";
import { BUTTON, ClientBadge, Empty, Pill, QUIET } from "./ui";
import { count } from "./words";

const TRUST_MINUTES = 60;

/** A session asked for from elsewhere ("See in History"), and when. */
export interface SessionFocus {
  id: string;
  at: number;
}

interface SessionsProps {
  sessions: SessionInfo[];
  /** The history list, for each session's commits. */
  commits: CommitInfo[];
  /** Where the vault can be put back to; a session with one can be restored to before it. */
  checkpoints?: Checkpoint[];
  /** Reads the lists again after a change. */
  onChanged(): Promise<void>;
  /** The session to open and scroll to. */
  focus?: SessionFocus | null;
}

export function SessionsTab({ sessions, commits, checkpoints = [], onChanged, focus = null }: SessionsProps) {
  if (sessions.length === 0) {
    return (
      <Empty icon="agent" title="No agent sessions yet">
        When Claude Code or another agent works on your notes through KastenFlow's MCP server, each connection shows up here with everything it changed.
      </Empty>
    );
  }
  return (
    <ul className="mt-3 space-y-2">
      {sessions.map((session) => (
        <SessionRow key={session.id} session={session} commits={commits} checkpoints={checkpoints.filter((c) => c.session === session.id)} onChanged={onChanged} focus={focus?.id === session.id ? focus : null} />
      ))}
    </ul>
  );
}

interface RowProps {
  session: SessionInfo;
  commits: CommitInfo[];
  /** This session's restore points, newest first. */
  checkpoints: Checkpoint[];
  onChanged(): Promise<void>;
  focus: SessionFocus | null;
}

function SessionRow({ session, commits, checkpoints, onChanged, focus }: RowProps) {
  const [open, setOpen] = useState(focus !== null);
  const row = useRef<HTMLLIElement>(null);
  useFoldGlide(row, open);
  // Once for each time it is asked for: shown again with its tab, a session that was folded since stays folded.
  const askedAgain = useNews();
  useEffect(() => {
    if (!askedAgain(focus) || !focus) return;
    setOpen(true);
    row.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  const [busy, setBusy] = useState(false);
  const trustedUntil = session.trustedUntil && session.trustedUntil > Date.now() ? session.trustedUntil : null;

  /** Changes how far the session is trusted, says so, and reads the list again: it holds until when. */
  const setTrust = async (act: (client: VaultClient) => Promise<unknown>, said: string) => {
    const { client, toast } = useWorkspace.getState();
    if (!client) return;
    setBusy(true);
    try {
      await act(client);
      toast(said);
    } catch (err) {
      toast(message(err), "failed");
    }
    await onChanged();
    setBusy(false);
    void useReview.getState().refresh();
  };
  const trust = () =>
    setTrust((client) => client.trustSession(session.id, TRUST_MINUTES), `Trusted this ${session.client} session for an hour: its soft limits are lifted, the refusals still apply`);
  const untrust = () => setTrust((client) => client.untrustSession(session.id), `This ${session.client} session is no longer trusted`);

  return (
    <li ref={row} className={`rounded-lg border bg-canvas shadow-(--kr-shadow) ${focus ? "border-(--kasten-agent)" : "border-line"}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3.5 py-2.5 text-left transition-colors hover:bg-panel/60">
        <ClientBadge client={session.client} />
        <span className="text-13">{sessionSpan(session.started, session.last)}</span>
        <span className="text-13 text-muted">{count(session.commits, "change")}</span>
        {session.undone && <Pill>Undone</Pill>}
        {trustedUntil && <Pill tone="ok">Trusted until {clock(trustedUntil)}</Pill>}
        <Icon name="chevron" className={`ml-auto size-3.5 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </button>

      {open && (
        <div data-fold-body="" className="border-t border-line px-3.5 pb-3.5 pt-2">
          <SessionStory session={session.id} client={session.client} onChanged={onChanged} log={commits} commits={session.commits} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {trustedUntil && (
              <button type="button" className={BUTTON} disabled={busy} onClick={() => void untrust()}>
                Stop trusting
              </button>
            )}
            {!session.undone && (
              <button type="button" className={trustedUntil ? QUIET : BUTTON} disabled={busy} onClick={() => void trust()}>
                {trustedUntil ? "Trust for another hour" : "Trust for an hour"}
              </button>
            )}
            <button type="button" className={QUIET} onClick={() => showAgent(session.id)}>
              Open in Agents
            </button>
          </div>
          {checkpoints.length > 0 && <RestorePoints points={checkpoints} onChanged={onChanged} />}
          {!session.undone && (
            <p className="mt-2 text-12 leading-snug text-muted">
              Trusting lifts this session's soft limits for an hour: how much of a note one edit may remove, how many notes it may change in 10 minutes and how many it may
              trash. The refusals stay: locked notes, templates, hidden folders and oversized writes.
            </p>
          )}
        </div>
      )}
    </li>
  );
}
