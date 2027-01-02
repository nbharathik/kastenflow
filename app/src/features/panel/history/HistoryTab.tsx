// The History tab: this page's versions, day by day, with who made each and
// how much it changed. Picking one shows the page itself as it was then
// (features/history/LookingLayer.tsx).

import { useEffect, useMemo, useRef, useState } from "react";

import type { CommitInfo, NoteMeta } from "../../../lib/vault/types";
import { EmptyState, ErrorLine } from "../../../ui/States";
import { Segmented, type Choice } from "../../../ui/Segmented";
import { Wait } from "../../../ui/Wait";
import { entriesOf, filterEntries, savesOf, type Filter } from "../../history/entries";
import { EntryList } from "../../history/EntryList";
import { lookAt, stopLooking, useLooking } from "../../history/look-state";
import { lookAmong, useLook, useLookPlace } from "../../history/looking";
import { useVaultStatus } from "../../workspace/status";
import { openSettingsAt } from "../../workspace/views/settings/jump";
import { useWorkspace } from "../../workspace/store";
import { errorText, type PanelPage } from "../page-edit";
import { usePanel } from "../panel-store";

/** Versions read at a time. */
const LIMIT = 50;
/** How far back a version that was asked for is looked for. */
const FAR = 5000;

const WHO: readonly Choice<Filter>[] = [
  { value: "all", label: "Everyone" },
  { value: "me", label: "Me" },
  { value: "agents", label: "Agents" },
];
const NAMED: Choice<Filter> = { value: "named", label: "Named" };

const NOBODY: Record<Filter, string> = { all: "", me: "None of these versions are yours.", agents: "No agent changed this page in these versions.", named: "None of these versions has a name." };

export function HistoryTab({ note, page }: { note: NoteMeta; body: string; page: PanelPage }) {
  const { client } = page;
  // Commits made by the clock change the vault status; fetch again then.
  const status = useVaultStatus((s) => s.status);
  const named = useLooking((s) => s.named);
  const [versions, setVersions] = useState<CommitInfo[] | null>(null);
  const [limit, setLimit] = useState(LIMIT);
  /** What `versions` was asked for: fewer than that are all there are. */
  const [asked, setAsked] = useState(LIMIT);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const place = useLookPlace();
  const look = useLook(place, note.path);
  /** What was read last: the first look, older versions and a name are wanted now, another save can wait. */
  const last = useRef<{ limit: number; named: number } | null>(null);
  /** Counts the asks to read it again. */
  const [round, setRound] = useState(0);
  const sought = usePanel((s) => (s.before?.path === note.path ? s.before.commit : null));

  // The version before a change was asked for: the page is shown as it was then, and the list reaches as far back.
  useEffect(() => {
    if (sought === null) return;
    let live = true;
    client.history(note.path, FAR).then(
      (found) => {
        if (!live) return;
        const all = entriesOf(found, { more: found.length >= FAR });
        const saves = all.flatMap(savesOf);
        const at = saves.findIndex((one) => one.version.id === sought);
        const wanted = at < 0 ? undefined : saves[at + 1];
        if (wanted) {
          const own = all.find((one) => one.version.id === wanted.version.id);
          setFilter("all");
          setLimit((was) => Math.max(was, found.findIndex((v) => v.id === wanted.version.id) + 1));
          lookAt(place, { path: note.path, entry: own ?? wanted, entries: all });
        } else useWorkspace.getState().toast("That version is from before the page was renamed or moved, so it is not in this list");
        usePanel.setState({ before: null });
      },
      (err: unknown) => live && setError(errorText(err)),
    );
    return () => {
      live = false;
    };
  }, [client, note.path, sought, place]);

  useEffect(() => {
    let live = true;
    const now = last.current === null || last.current.limit !== limit || last.current.named !== named;
    // At once when the tab opens; after a pause while the page is being edited.
    const timer = setTimeout(
      () => {
        client.history(note.path, limit).then(
          (found) => {
            if (!live) return;
            last.current = { limit, named };
            setVersions(found);
            setAsked(limit);
            setError(null);
          },
          (err: unknown) => live && setError(errorText(err)),
        );
      },
      now ? 0 : 1000,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, note.path, note.modified, status, limit, named, round]);

  const more = versions !== null && versions.length >= asked;
  const entries = useMemo(() => entriesOf(versions ?? [], { more }), [versions, more]);
  const hasNames = entries.some((entry) => entry.label !== null);
  const by = filter === "named" && !hasNames ? "all" : filter;
  const kept = useMemo(() => filterEntries(entries, by), [entries, by]);
  useEffect(() => {
    if (kept.length > 0) lookAmong(place, note.path, kept);
  }, [place, note.path, kept]);

  if (error) return <ErrorLine message={`The history could not be read: ${error}`} safe="The page itself is as you left it." onRetry={() => setRound((n) => n + 1)} />;
  if (!versions) return <Wait className="kasten-panel-empty" label="Reading the history" />;
  if (versions.length === 0) {
    const off = status !== null && !status.history;
    return off ? (
      <EmptyState icon="history" title="History is off" text="Earlier versions of your pages are not kept." action={{ label: "Turn it on in Settings", run: () => openSettingsAt({ group: "history", row: "history.history" }) }} />
    ) : (
      <EmptyState icon="history" title="No versions yet" text="Each saved change to this page is kept as a version you can go back to." />
    );
  }
  const older = more ? () => setLimit(asked + LIMIT) : undefined;
  return (
    <div className="history-tab">
      <Segmented label="Made by" className="history-filter" value={by} choices={hasNames ? [...WHO, NAMED] : WHO} onChange={setFilter} />
      {kept.length === 0 && <p className="history-none">{NOBODY[by]}</p>}
      <EntryList
        label="Versions"
        entries={kept}
        client={client}
        path={note.path}
        shown={look?.entry.id ?? null}
        onShow={(entry) => (entry ? lookAt(place, { path: note.path, entry, entries: kept }) : stopLooking(place))}
        onOlder={older}
        busy={limit !== asked}
      />
    </div>
  );
}
