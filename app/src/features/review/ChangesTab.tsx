// Every change, newest first and grouped by day, a hundred commits at a time;
// a search and "You" or "Agents" narrow it down. Small saves of one page close
// together are one row, as in the page's own history (features/history).

import { useDeferredValue, useEffect, useMemo } from "react";

import type { CommitInfo } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { Segmented, type Choice } from "../../ui/Segmented";
import { entriesOf } from "../history/entries";
import { usePlaceState } from "../workspace/place-state";
import { describeChange } from "./change-words";
import { CommitRow, SavesRow } from "./CommitRow";
import { groupByDay, undoneIds } from "./group";
import { BUTTON, Empty, QUIET } from "./ui";

/** Commits drawn per page. */
export const PAGE = 100;

export type Who = "all" | "you" | "agents" | "today" | "named";

const WHO: readonly Choice<Who>[] = [
  { value: "all", label: "All" },
  { value: "you", label: "You" },
  { value: "agents", label: "Agents", icon: "agent" },
  { value: "today", label: "Today by agents", icon: "agent" },
];
const NAMED: Choice<Who> = { value: "named", label: "Named", icon: "bookmark" };

/** The commits a search and an author filter keep. "Today by agents" keeps
 * what agents changed since midnight, local time; `now` is for tests. */
export function filterCommits(commits: readonly CommitInfo[], query: string, who: Who, now: Date = new Date()): CommitInfo[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return commits.filter((c) => {
    if ((who === "you" && c.agent) || ((who === "agents" || who === "today") && !c.agent)) return false;
    if (who === "today" && c.time < midnight) return false;
    if (who === "named" && !c.label) return false;
    if (words.length === 0) return true;
    const change = describeChange(c.summary);
    const text = `${change.subject} ${change.action ?? ""} ${change.detail ?? ""} ${c.author} ${c.label ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

interface ChangesProps {
  commits: CommitInfo[];
  /** The list stopped at its limit, so older commits may exist. */
  full: boolean;
  /** Asks for older commits than the list holds. */
  onOlder(): void;
  /** A filter asked for from elsewhere (Home's "Agents today"): it is chosen when it arrives. */
  preset?: { who: Who; at: number } | null;
}

export function ChangesTab({ commits, full, onOlder, preset = null }: ChangesProps) {
  const [shown, setShown] = usePlaceState("changes limit", PAGE);
  const [query, setQuery] = usePlaceState("changes query", "");
  const [who, setWho] = usePlaceState<Who>("changes by", preset?.who ?? "all");
  useEffect(() => {
    if (preset) setWho(preset.who);
  }, [preset]);
  const typed = useDeferredValue(query);
  // A name stands with the version it is for, so it is found and filtered with it.
  const versions = useMemo(() => entriesOf(commits, { pages: true }).flatMap((entry) => (entry.label === null ? entry.versions : [{ ...entry.version, label: entry.label }])), [commits]);
  const hasNames = useMemo(() => versions.some((c) => c.label), [versions]);
  const by = who === "named" && !hasNames ? "all" : who;
  const kept = useMemo(() => filterCommits(versions, typed, by), [versions, typed, by]);
  const groups = useMemo(() => groupByDay(entriesOf(kept.slice(0, shown), { pages: true }), (entry) => entry.version.time), [kept, shown]);
  const undone = useMemo(() => undoneIds(commits), [commits]);

  if (commits.length === 0) {
    return (
      <Empty icon="history" title="No changes yet">
        Every edit is kept as a version once history is on. Your changes and your agents' show up here.
      </Empty>
    );
  }
  const filtered = typed.trim() !== "" || by !== "all";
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
      </div>
      {filtered && kept.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-2 text-center text-13 text-muted">
          <p>{who === "today" && typed.trim() === "" ? "No agent changes today" : full ? "No changes match in the ones read so far." : "No changes match."}</p>
          <div className="flex gap-2">
            {full && who !== "today" && (
              <button type="button" className={BUTTON} onClick={onOlder}>
                Look further back
              </button>
            )}
            <button
              type="button"
              className={QUIET}
              onClick={() => {
                setQuery("");
                setWho("all");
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
              if (kept.length <= shown) onOlder();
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
