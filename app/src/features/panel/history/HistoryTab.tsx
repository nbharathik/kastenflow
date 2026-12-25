// The History tab: this note's versions as a timeline with a slider to scrub
// through them, and the chosen one's text, its changes and "Restore this
// version".

import "./history.css";

import { useEffect, useRef, useState } from "react";

import { useFlip } from "../../../lib/flip";
import { relativeTime } from "../../../lib/dates";
import type { CommitInfo, NoteMeta } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { ErrorLine } from "../../../ui/States";
import { Wait } from "../../../ui/Wait";
import { describeChange } from "../../review/change-words";
import { useWorkspace } from "../../workspace/store";
import { useVaultStatus } from "../../workspace/status";
import { openSettingsAt } from "../../workspace/views/settings/jump";
import { errorText, type PanelPage } from "../page-edit";
import { usePanel } from "../panel-store";
import { authorOf } from "./versions";
import { VersionView } from "./VersionView";

const LIMIT = 50;
/** How far back a version that was asked for is looked for. */
const FAR = 5000;

export function HistoryTab({ note, body, page }: { note: NoteMeta; body: string; page: PanelPage }) {
  const { client } = page;
  // Commits made by the clock change the vault status; fetch again then.
  const status = useVaultStatus((s) => s.status);
  const [versions, setVersions] = useState<CommitInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [showChanges, setShowChanges] = useState(false);
  const texts = useRef(new Map<string, string | null>());
  const asked = usePanel((s) => (s.before?.path === note.path ? s.before.commit : null));
  // Once a version far back was asked for, the list keeps reaching to it.
  const [limit, setLimit] = useState(LIMIT);

  useEffect(() => {
    if (asked === null) return;
    let live = true;
    client.history(note.path, FAR).then(
      (found) => {
        if (!live) return;
        const at = found.findIndex((v) => v.id === asked);
        const wanted = at < 0 ? undefined : found[at + 1];
        if (wanted) {
          setLimit((was) => Math.max(was, at + 2));
          setVersions(found.slice(0, Math.max(LIMIT, at + 2)));
          setPicked(wanted.id);
        } else useWorkspace.getState().toast("That version is from before the page was renamed or moved, so it is not in this list");
        usePanel.setState({ before: null });
      },
      (err: unknown) => live && setError(errorText(err)),
    );
    return () => {
      live = false;
    };
  }, [client, note.path, asked]);
  // Counts the restores: each is a version of its own, and shows without the pause.
  const [restores, setRestores] = useState(0);
  const [round, setRound] = useState(0);
  const read = useRef(-1);

  useEffect(() => {
    let live = true;
    // At once when the tab opens and after a restore; after a pause while the page is being edited.
    const timer = setTimeout(
      () => {
        client.history(note.path, limit).then(
          (found) => {
            if (!live) return;
            read.current = restores;
            setVersions(found);
            setError(null);
          },
          (err: unknown) => live && setError(errorText(err)),
        );
      },
      read.current === restores ? 1000 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, note.path, note.modified, status, restores, limit, round]);

  const list = useRef<HTMLOListElement>(null);
  useFlip(list, versions);

  const index = versions ? Math.max(0, versions.findIndex((v) => v.id === picked)) : 0;
  const selected = useRef<HTMLLIElement | null>(null);
  // A block body: newer engines return a Promise from scrollIntoView, and
  // an effect may return only its cleanup.
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (error) return <ErrorLine message={`The history could not be read: ${error}`} safe="The page is unchanged." onRetry={() => setRound((n) => n + 1)} />;
  if (!versions) return <Wait className="kasten-panel-empty" label="Reading the history" />;
  if (versions.length === 0) {
    const off = status !== null && !status.history;
    return (
      <div className="kasten-history-empty">
        <Icon name="history" className="size-6" />
        <p>{off ? "History is off, so earlier versions are not kept." : "No versions yet. Each saved change to this page is kept as a version you can go back to."}</p>
        {off && (
          <button type="button" className="kasten-panel-button" onClick={() => openSettingsAt({ group: "history", row: "history.history" })}>
            Turn it on in Settings
          </button>
        )}
      </div>
    );
  }

  const version = versions[index]!;
  const last = versions.length - 1;
  return (
    <div className="kasten-history">
      {versions.length > 1 && (
        <div className="kasten-scrub">
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={last - index}
            aria-label="Scrub through versions"
            aria-valuetext={`${relativeTime(version.time)}, ${version.summary}`}
            onChange={(e) => setPicked(versions[last - Number(e.target.value)]!.id)}
          />
          <div className="kasten-scrub-ends" aria-hidden="true">
            <span>Oldest</span>
            <span>
              {versions.length - index} of {versions.length}
            </span>
            <span>Newest</span>
          </div>
        </div>
      )}
      <ol ref={list} className="kasten-timeline" aria-label="Versions">
        {versions.map((v, i) => (
          <li key={v.id} data-flip={v.id} ref={i === index ? selected : undefined} className={i === index ? "is-selected" : undefined}>
            <button type="button" aria-current={i === index ? "true" : undefined} onClick={() => setPicked(v.id)}>
              <span className="kasten-version-line">
                <span className="kasten-version-when" title={new Date(v.time).toLocaleString()}>
                  {relativeTime(v.time)}
                </span>
                {v.agent && <span className="kasten-agent-badge">Agent</span>}
                <span className="kasten-version-who">{authorOf(v)}</span>
              </span>
              <span className="kasten-version-what" title={v.message}>
                <VersionWords summary={v.summary} />
                {v.approvedBy && ` · approved by ${v.approvedBy}`}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <VersionView
        key={version.id}
        version={version}
        path={note.path}
        current={body}
        texts={texts.current}
        showChanges={showChanges}
        onShowChanges={setShowChanges}
        onRestored={() => {
          setPicked(null);
          setRestores((n) => n + 1);
        }}
        page={page}
      />
    </div>
  );
}

/** What a version did to this page, without the page's own title. */
function VersionWords({ summary }: { summary: string }) {
  const change = describeChange(summary);
  if (!change.action) return summary;
  return change.detail ? `${change.action} ${change.detail}` : change.action;
}
