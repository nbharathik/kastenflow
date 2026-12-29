// What changed in a project since it was last reviewed, and who changed it:
// the files that are newer than the review, each asked of the history once
// for every time it was saved.

import { useEffect, useMemo, useState } from "react";

import { addDays, dateOf, isDay } from "../../../lib/dates";
import type { CommitInfo, NoteMeta, VaultClient } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { iconOf, titleOf } from "../../workspace/names";
import type { ProjectParts } from "../project-data";

/** The most changed things listed. */
export const MOST_CHANGED = 12;
/** A project never reviewed shows its last days. */
const DAYS = 7;
/** The versions of a file looked at for who changed it. */
const VERSIONS = 10;
/** Saves of the page being written come one after another: the history is asked when they pause. */
const SETTLE_MS = 1500;

export interface Changed {
  path: string;
  title: string;
  icon: string;
  modified: number;
  /** A page, whose changes its own history shows; a file has none beside it. */
  page: boolean;
}

/** The day to look back to, and whether it was a review. A review counts from the start of its day. */
export function since(props: Record<string, unknown>, today: string): { day: string; reviewed: boolean } {
  const last = typeof props.last_review === "string" ? props.last_review.slice(0, 10) : "";
  return isDay(last) ? { day: last, reviewed: true } : { day: addDays(today, -DAYS), reviewed: false };
}

/** What in the project was saved from `day` on, the newest first. */
export function changedIn(parts: ProjectParts, day: string): Changed[] {
  const from = dateOf(day).getTime();
  const file = (icon: string) => (f: { path: string; title: string; modified: number }) => ({ path: f.path, title: f.title, icon, modified: f.modified, page: false });
  return [
    ...parts.recent.map((n: NoteMeta) => ({ path: n.path, title: titleOf(n), icon: iconOf(n), modified: n.modified, page: true })),
    ...parts.boards.map(file(lineIcon("board"))),
    ...parts.decks.map(file(lineIcon("present"))),
    ...parts.diagrams.map(file(lineIcon("diagram"))),
  ]
    .filter((c) => c.modified >= from)
    .sort((a, b) => b.modified - a.modified)
    .slice(0, MOST_CHANGED);
}

/** Who changed a file from `from` on: "You", an agent by its name, or both; null when the history has nothing of it. */
export function whoIn(commits: readonly CommitInfo[], from: number): string | null {
  const names = new Set(commits.filter((c) => c.time >= from).map((c) => (c.agent ? c.author.replace(/^agent:/, "") || "An agent" : "You")));
  return names.size === 0 ? null : [...names].sort((a, b) => (a === "You" ? -1 : b === "You" ? 1 : a.localeCompare(b))).join(", ");
}

/** Who changed each file, by its path, kept with the save it was asked for. */
type Who = Readonly<Record<string, { modified: number; who: string | null }>>;

export function useWho(client: VaultClient | null, changed: readonly Changed[], day: string): (path: string) => string | null {
  const [who, setWho] = useState<Who>({});
  const wanted = useMemo(() => changed.map((c) => `${c.path}|${c.modified}`).join("\n"), [changed]);
  useEffect(() => {
    if (!client) return;
    let live = true;
    const from = dateOf(day).getTime();
    const missing = changed.filter((c) => who[c.path]?.modified !== c.modified);
    if (missing.length === 0) return;
    const ask = async () => {
      const found: Record<string, Who[string]> = {};
      // One at a time: the list is a side matter, and the page beside it may be saving.
      for (const { path, modified } of missing) {
        if (!live) return;
        // A file whose history can't be read is listed without a name.
        const commits = await client.history(path, VERSIONS).catch(() => []);
        found[path] = { modified, who: whoIn(commits, from) };
      }
      if (live) setWho((now) => ({ ...now, ...found }));
    };
    const timer = setTimeout(() => void ask(), Object.keys(who).length === 0 ? 0 : SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `wanted` stands for the list; what is known already only spares questions.
  }, [client, wanted, day]);
  return (path) => who[path]?.who ?? null;
}
