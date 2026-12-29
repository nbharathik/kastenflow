import "./review.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BackupLine } from "../backup/BackupLine";
import { ErrorLine } from "../../ui/States";
import { HistoryOnlyHere } from "../backup/told-up-front";
import { TODAY_BY_AGENTS } from "./today-by-agents";
import type { Checkpoint, CommitInfo, SessionInfo } from "../../lib/vault/types";
import { usePlaceState } from "../workspace/place-state";
import { useWorkspace } from "../workspace/store";
import { ChangesTab } from "./ChangesTab";
import { useSessionRequests } from "./session-request";
import { SessionsTab, type SessionFocus } from "./SessionsTab";
import { message } from "./store";
import { Tabs } from "../../ui/Tabs";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";

/** Commits read at first; "Show more" past them, and looking further back, reads twice as many. */
const HISTORY_BATCH = 300;
const SESSION_LIMIT = 50;

type Tab = "changes" | "sessions";

/** The vault's history: every change, and
 * agent sessions to look through or undo. */
export function History() {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const [tab, setTab] = usePlaceState<Tab>("tab", "changes");
  const [limit, setLimit] = usePlaceState("history limit", HISTORY_BATCH);
  const [commits, setCommits] = useState<CommitInfo[] | null>(null);
  // How many were asked for when `commits` were read: with that many there, older ones may exist.
  const [readTo, setReadTo] = useState(limit);
  const [looking, setLooking] = useState(false);
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<SessionFocus | null>(null);
  const reads = useRef(0);
  // Home's "Agents today" opens History on the changes agents made today.
  const asked = useWorkspace((s) => s.place.view === "history" && s.place.path === TODAY_BY_AGENTS);
  const preset = useMemo(() => (asked ? { who: "today" as const, at: Date.now() } : null), [asked]);
  useEffect(() => {
    if (asked) setTab("changes");
  }, [asked]);

  // "See in History" on an agent's writing opens its session here.
  useSessionRequests((id) => {
    setTab("sessions");
    setFocus({ id, at: Date.now() });
  });

  const load = useCallback(async () => {
    if (!client) return;
    const read = ++reads.current;
    try {
      // The restore points are a convenience: not having them never hides the history.
      const [found, runs, points] = await Promise.all([client.history(null, limit), client.sessions(SESSION_LIMIT), Promise.resolve().then(() => client.checkpoints()).catch((): Checkpoint[] => [])]);
      if (read !== reads.current) return;
      setCheckpoints(points);
      setCommits(found);
      setReadTo(limit);
      setSessions([...runs].sort((a, b) => b.last - a.last || (a.id < b.id ? 1 : -1)));
      setError(null);
    } catch (err) {
      if (read !== reads.current) return;
      setError(message(err));
      setCommits((c) => c ?? []);
      setSessions((s) => s ?? []);
    }
    setLooking(false);
  }, [client, limit]);

  const older = () => {
    setLooking(true);
    setLimit((l) => l * 2);
  };

  // Reads again when the notes change: agents and other apps write while the view is open.
  useEffect(() => {
    void load();
  }, [load, notes]);

  // And when the window comes back: a session can be trusted, or not any more, from the command line.
  useEffect(() => {
    const look = () => void load();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [load]);

  useEffect(() => () => void (reads.current += 1), []);

  const runs = sessions?.length || undefined;
  const tabs = useMemo(
    () => (
      <Tabs
        label="History"
        ids="history"
        className="is-seg"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "changes", label: "Changes" },
          { value: "sessions", label: "Agent sessions", count: runs },
        ]}
      />
    ),
    [tab, setTab, runs],
  );

  return (
    <ViewFrame title="History" className="pb-24" middle={tabs}>
      <HistoryOnlyHere />
      <BackupLine />

      {error && (
        <div className="mt-4">
          <ErrorLine message={`Could not read the history: ${error}`} safe="Your notes are unchanged." onRetry={() => void load()} />
        </div>
      )}

      <div role="tabpanel" id={`history-panel-${tab}`} aria-labelledby={`history-tab-${tab}`}>
        {commits === null || sessions === null ? (
          <Wait className="py-10 text-center" label="Reading the history" />
        ) : tab === "changes" ? (
          <ChangesTab commits={commits} full={commits.length >= readTo} looking={looking} failed={error !== null} onOlder={older} preset={preset} />
        ) : (
          <SessionsTab sessions={sessions} commits={commits} checkpoints={checkpoints} onChanged={load} focus={focus} />
        )}
      </div>
    </ViewFrame>
  );
}
