// Every change, newest first and grouped by day, a hundred commits at a time;
// a search, who made it, and one agent, project or day narrow it down. Small
// saves of one page close together are one row, as in the page's own history
// (features/history).

import { useDeferredValue, useEffect, useMemo, useState } from "react";

import type { CommitInfo } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { Segmented, type Choice } from "../../ui/Segmented";
import { Wait } from "../../ui/Wait";
import { entriesOf } from "../history/entries";
import { usePlaceState } from "../workspace/place-state";
import { useWorkspace } from "../workspace/store";
import { ChangeFilter, FilterChips } from "./ChangeFilter";
import { filterCommits, NO_NARROW, type Narrow, type Who } from "./change-filter";
import { CommitRow, SavesRow } from "./CommitRow";
import { groupByDay, undoneIds } from "./group";
import { message } from "./store";
import { BUTTON, Empty, QUIET } from "./ui";

/** Commits drawn per page. */
export const PAGE = 100;
/** Commits of one project read at first; twice as many each time after. */
const PROJECT_BATCH = 300;
const NO_COMMITS: CommitInfo[] = [];

export { filterCommits };

const WHO: readonly Choice<Who>[] = [
  { value: "all", label: "All" },
  { value: "you", label: "You" },
  { value: "agents", label: "Agents", icon: "agent" },
  { value: "today", label: "Today by agents", icon: "agent" },
];
const NAMED: Choice<Who> = { value: "named", label: "Named", icon: "bookmark" };

interface ChangesProps {
  commits: CommitInfo[];
  /** The list stopped at its limit, so older commits may exist. */
  full: boolean;
  /** Older commits are being read. */
  looking?: boolean;
  /** They could not be read. */
  failed?: boolean;
  /** Asks for older commits than the list holds. */
  onOlder(): void;
  /** A filter asked for from elsewhere (Home's "Agents today"): it is chosen when it arrives. */
  preset?: { who: Who; at: number } | null;
}

interface ProjectChanges {
  list: CommitInfo[] | null;
  error: string | null;
  /** How many were asked for when this was read. */
  limit: number;
}

/** The changes that touched one project, from the vault: the history of its folder. Null while it is read. */
function useProjectChanges(folder: string | null, limit: number): ProjectChanges {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const [read, setRead] = useState<(ProjectChanges & { folder: string }) | null>(null);
  useEffect(() => {
    if (!client || folder === null) return;
    let live = true;
    client.history(folder, limit).then(
      (list) => live && setRead({ folder, list, error: null, limit }),
      (err: unknown) => live && setRead({ folder, list: null, error: message(err), limit }),
    );
    return () => {
      live = false;
    };
  }, [client, folder, limit, notes]);
  return read && read.folder === folder ? read : { list: null, error: null, limit };
}

export function ChangesTab({ commits: everything, full: listFull, looking: listLooking = false, failed = false, onOlder, preset = null }: ChangesProps) {
  const [shown, setShown] = usePlaceState("changes limit", PAGE);
  const [query, setQuery] = usePlaceState("changes query", "");
  const [who, setWho] = usePlaceState<Who>("changes by", preset?.who ?? "all");
  useEffect(() => {
    if (preset) setWho(preset.who);
  }, [preset]);
  const [narrow, setNarrow] = usePlaceState<Narrow>("changes narrowed", NO_NARROW);
  const [projectLimit, setProjectLimit] = usePlaceState("changes project limit", PROJECT_BATCH);
  const typed = useDeferredValue(query);
  const { project } = narrow;
  const ofProject = useProjectChanges(project, projectLimit);
  const commits = project === null ? everything : (ofProject.list ?? NO_COMMITS);
  const full = project === null ? listFull : commits.length >= ofProject.limit;
  const looking = project === null ? listLooking : ofProject.limit !== projectLimit;
  const older = project === null ? onOlder : () => setProjectLimit((n) => n * 2);
  // A name stands with the version it is for, so it is found and filtered with it.
  const versions = useMemo(() => entriesOf(commits, { pages: true }).flatMap((entry) => (entry.label === null ? entry.versions : [{ ...entry.version, label: entry.label }])), [commits]);
  const hasNames = useMemo(() => versions.some((c) => c.label), [versions]);
  const by = who === "named" && !hasNames ? "all" : who;
  const kept = useMemo(() => filterCommits(versions, typed, by, new Date(), narrow), [versions, typed, by, narrow]);
  const groups = useMemo(() => groupByDay(entriesOf(kept.slice(0, shown), { pages: true }), (entry) => entry.version.time), [kept, shown]);
  const undone = useMemo(() => undoneIds(everything), [everything]);
  // Looking further back goes on by itself until something matches or there is no more.
  const [seeking, setSeeking] = useState(false);
  useEffect(() => {
    if (!seeking || looking) return;
    if (kept.length > 0 || !full || failed) setSeeking(false);
    else older();
  }, [seeking, looking, kept, full, failed]);
  const lookBack = () => {
    setSeeking(true);
    older();
  };

  if (everything.length === 0) {
    return (
      <Empty icon="history" title="No changes yet">
        Every edit is kept as a version once history is on. Your changes and your agents' show up here.
      </Empty>
    );
  }
  const narrowed = Object.values(narrow).some((value) => value !== null);
  const filtered = typed.trim() !== "" || by !== "all" || narrowed;
  const more = kept.length > shown || full;
  return (
    <div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-canvas px-2.5 focus-within:border-accent">
          <Icon name="search" className="size-4 shrink-0 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a change: a note, a word, an agent"
            aria-label="Find a change"
            className="min-w-0 flex-1 bg-transparent text-13 outline-none placeholder:text-muted"
          />
        </label>
        <Segmented label="Made by" value={by} choices={hasNames ? [...WHO, NAMED] : WHO} onChange={setWho} />
        <ChangeFilter commits={everything} value={narrow} onChange={setNarrow} />
      </div>
      <FilterChips value={narrow} onChange={setNarrow} />
      {project !== null && ofProject.list === null ? (
        ofProject.error === null ? (
          <Wait className="py-10 text-center" label="Reading the project's history" />
        ) : (
          <p role="alert" className="mt-6 text-13 text-(--kr-bad-ink)">
            Could not read the project's history: {ofProject.error}
          </p>
        )
      ) : filtered && kept.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-2 text-center text-13 text-muted">
          <p role="status">{who === "today" && typed.trim() === "" && !narrowed ? "No agent changes today" : seeking ? "Looking further back…" : full ? "No changes match in the ones read so far." : "No changes match."}</p>
          <div className="flex gap-2">
            {full && !seeking && who !== "today" && (
              <button type="button" className={BUTTON} onClick={lookBack}>
                Look further back
              </button>
            )}
            <button
              type="button"
              className={QUIET}
              onClick={() => {
                setQuery("");
                setWho("all");
                setNarrow(NO_NARROW);
              }}
            >
              Clear the filter
            </button>
          </div>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.day} aria-label={group.label} className="mt-5 first:mt-3">
            <h2 className="sticky top-0 z-10 -mx-2 bg-canvas px-2 py-1.5 text-12 font-medium text-muted">{group.label}</h2>
            <ul className="space-y-px">
              {group.items.map((entry) =>
                entry.versions.length > 1 ? <SavesRow key={entry.id} entry={entry} undone={undone} /> : <CommitRow key={entry.id} commit={entry.version} undone={undone.has(entry.version.id)} />,
              )}
            </ul>
          </section>
        ))
      )}
      {more && kept.length > 0 && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              if (kept.length <= shown) older();
              setShown((n) => n + PAGE);
            }}
          >
            Show more
          </button>
        </div>
      )}
    </div>
  );
}
