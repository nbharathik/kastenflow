// A history as a person reads it: who, when and what, out of the vault's
// commits. A name given to a version stands with that version, not as an entry
// of its own, and small saves close together are one entry, which holds them
// all. Pure, for the history of one page or, with `pages`, of several.

import { isoDay } from "../../lib/dates";
import type { CommitInfo } from "../../lib/vault/types";
import { describeChange, type ChangeWords } from "../review/change-words";
import { clientHue, clientOf, splitSummary } from "../review/words";

export interface Who {
  kind: "you" | "agent";
  /** "You", or the agent's name. */
  name: string;
  /** An agent's own colour (`clientHue`); null for a person. */
  hue: number | null;
}

export interface Entry {
  /** Stays the same while newer saves join the entry. */
  id: string;
  /** What it left: its newest version. */
  version: CommitInfo;
  /** Everything in it, the newest first; more than one when saves are folded. */
  versions: readonly CommitInfo[];
  /** The version it started from: null when there was none, undefined when that is not known (older ones are not read yet, or it is a history of several pages). */
  before: CommitInfo | null | undefined;
  who: Who;
  words: ChangeWords;
  /** The name a person or an agent gave the version. */
  label: string | null;
  /** What page it is about, in a history of several. */
  page: string | null;
}

export interface EntryOptions {
  /** The history is of several pages: each entry says which. */
  pages?: boolean;
  /** There are older versions than these. */
  more?: boolean;
}

/** Saves no further apart than this are one entry, as long as all of them are within an hour. */
const FOLD_MS = 10 * 60_000;
const FOLD_MOST_MS = 60 * 60_000;
/** The ordinary changes: only these fold. */
const SMALL = new Set(["edit", "append", "section", "props", "tags", "task", "highlight", "comment", "order", "external"]);

export const whoOf = ({ agent, author }: Pick<CommitInfo, "agent" | "author">): Who =>
  agent ? { kind: "agent", name: clientOf(author).trim() || "Agent", hue: clientHue(clientOf(author)) } : { kind: "you", name: "You", hue: null };

/** Whether a commit only gives a version its name. */
const names = ({ label, summary }: CommitInfo) => Boolean(label) && summary.startsWith("version: ");

/** The versions among `commits`, and the names they go by. A name whose version is not to be found stays an entry, unless it may be among the older ones. */
function namedIn(commits: readonly CommitInfo[], { pages, more }: EntryOptions): { versions: CommitInfo[]; labels: Map<string, string> } {
  const known = new Set(commits.filter((c) => !names(c)).map((c) => c.id));
  const labels = new Map<string, string>();
  const versions = commits.filter((commit, i) => {
    if (!names(commit)) return true;
    // Without an id the name is for the page as it stood; which page that was, a history of several does not say.
    const at = commit.labelAt ?? (pages ? undefined : commits.slice(i + 1).find((c) => !names(c))?.id);
    if (at === undefined || !known.has(at)) return pages || !more;
    // The newest name is the one it has.
    if (!labels.has(at)) labels.set(at, commit.label!);
    return false;
  });
  for (const { id, label } of versions) if (label && !labels.has(id)) labels.set(id, label);
  return { versions, labels };
}

/** The entries of a history, newest first as `commits` are. */
export function entriesOf(commits: readonly CommitInfo[], options: EntryOptions = {}): Entry[] {
  const { versions, labels } = namedIn(commits, options);
  const small = (c: CommitInfo) => SMALL.has(splitSummary(c.summary).verb ?? "") && !labels.has(c.id) && !c.undoes && !c.merge;
  const pageOf = (c: CommitInfo) => (options.pages ? describeChange(c.summary).subject : null);
  const together = (run: readonly CommitInfo[], older: CommitInfo): boolean => {
    const [first, last] = [run[0]!, run.at(-1)!];
    return (
      small(last) &&
      small(older) &&
      older.author === last.author &&
      older.agent === last.agent &&
      older.session === last.session &&
      older.approvedBy === last.approvedBy &&
      last.time - older.time <= FOLD_MS &&
      first.time - older.time <= FOLD_MOST_MS &&
      isoDay(new Date(first.time)) === isoDay(new Date(older.time)) &&
      pageOf(older) === pageOf(last)
    );
  };
  const runs: CommitInfo[][] = [];
  for (const commit of versions) {
    const run = runs.at(-1);
    if (run && together(run, commit)) run.push(commit);
    else runs.push([commit]);
  }
  return runs.map((run, i) => {
    const version = run[0]!;
    const words = describeChange(version.summary);
    const same = run.every((c) => describeChange(c.summary).action === words.action);
    return {
      id: run.at(-1)!.id,
      version,
      versions: run,
      before: options.pages ? undefined : (runs[i + 1]?.[0] ?? (options.more ? undefined : null)),
      who: whoOf(version),
      words: run.length === 1 ? words : same ? { ...words, detail: null } : { ...words, action: "Edited", icon: "edit", detail: null },
      label: labels.get(version.id) ?? null,
      page: pageOf(version),
    };
  });
}

/** The saves folded in an entry, each as an entry of its own. */
export const savesOf = (entry: Entry): Entry[] =>
  entry.versions.map((version, i) => ({ ...entry, id: `${entry.id}/${version.id}`, version, versions: [version], before: entry.versions[i + 1] ?? entry.before, words: describeChange(version.summary) }));

export type Filter = "all" | "me" | "agents" | "named";

export const filterEntries = (entries: readonly Entry[], filter: Filter): readonly Entry[] =>
  filter === "all" ? entries : entries.filter(({ who, label }) => (filter === "named" ? label !== null : who.kind === (filter === "me" ? "you" : "agent")));

/** The entry after `id` (older) or before it (newer). From a save inside an entry it goes save by save, then on to the next entry. */
export function stepFrom(entries: readonly Entry[], { id, version }: Entry, by: "older" | "newer"): Entry | null {
  const order = entries.flatMap((entry) => (id.startsWith(`${entry.id}/`) ? savesOf(entry) : [entry]));
  let at = order.findIndex((entry) => entry.id === id);
  if (at < 0) at = order.findIndex((entry) => entry.versions.some((v) => v.id === version.id));
  return (at < 0 ? null : order[at + (by === "older" ? 1 : -1)]) ?? null;
}
