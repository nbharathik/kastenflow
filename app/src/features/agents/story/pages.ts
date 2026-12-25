// A session's work as a story: its commits and what it asked for, by the page
// they are about, the page it was on last first. Pure, so it is easy to test.

import type { IconName } from "../../../ui/icons";
import { withoutPageEnding } from "../../../lib/vault/note-name";
import type { ChangedFile, CommitInfo, Proposal } from "../../../lib/vault/types";
import { describeChange } from "../../review/change-words";
import { millisOf } from "../../review/group";

/** A commit with the files it changed; null while they are not read, or cannot be. */
export interface ReadCommit {
  commit: CommitInfo;
  files: ChangedFile[] | null;
}

/** What one commit did to one page. */
export interface StoryChange {
  commit: CommitInfo;
  /** Null when what it did cannot be shown: its files could not be read, or there are none. */
  file: ChangedFile | null;
  /** Other pages the same commit changed; undoing it whole takes them back too. */
  others: number;
}

export interface StoryPage {
  /** Its path now, or `OTHER`. */
  path: string;
  /** A name for it when no list has one. */
  name: string;
  /** Newest first. */
  changes: StoryChange[];
  /** What it asked for here and waits, oldest first. */
  proposals: Proposal[];
  last: number;
}

/** Where changes to no page are gathered. */
export const OTHER = "";

/** Kasten's own files (a proposal waiting, settings) are not pages. */
const isOwn = (path: string) => path.startsWith(".kasten/");

const stem = (path: string) => withoutPageEnding(path.slice(path.lastIndexOf("/") + 1)).replace(/\.(canvas|deck|drawio)$/, "");

/** A renamed or moved page's two halves as one change of the page where it is now. */
function joinMoved(files: readonly ChangedFile[]): { files: ChangedFile[]; moved: [from: string, to: string][] } {
  const gone = files.filter((f) => f.after === null && f.before !== null);
  const came = files.filter((f) => f.before === null && f.after !== null);
  const pairs = new Map<string, ChangedFile>();
  for (const to of came) {
    // The same text under another name; the only pair there is may differ (a rename writes the title).
    const from = gone.find((f) => !pairs.has(f.path) && f.before === to.after) ?? (gone.length === 1 && came.length === 1 ? gone[0] : undefined);
    if (from) pairs.set(from.path, to);
  }
  const taken = new Set([...pairs.values()].map((f) => f.path));
  const joined = files.flatMap((file): ChangedFile[] => {
    const to = pairs.get(file.path);
    if (to && file.after === null) return [{ path: to.path, before: file.before, after: to.after }];
    return taken.has(file.path) ? [] : [file];
  });
  return { files: joined, moved: [...pairs].map(([from, to]) => [from, to.path]) };
}

const isMove = (summary: string) => /^(rename|move|file)\b/.test(summary);

/** The pages of a session. `commits` newest first, `proposals` those that wait. */
export function storyPages(commits: readonly ReadCommit[], proposals: readonly Proposal[]): StoryPage[] {
  const pages = new Map<string, StoryPage>();
  /** Where a page that was renamed since is now. */
  const nowAt = new Map<string, string>();
  const page = (path: string, name: string, time: number): StoryPage => {
    const had = pages.get(path);
    if (had) {
      had.last = Math.max(had.last, time);
      return had;
    }
    const made: StoryPage = { path, name, changes: [], proposals: [], last: time };
    pages.set(path, made);
    return made;
  };

  for (const { commit, files } of commits) {
    if (files === null || files.length === 0) {
      page(OTHER, "Other changes", commit.time).changes.push({ commit, file: null, others: 0 });
      continue;
    }
    const seen = files.filter((f) => !isOwn(f.path) && !(f.path.endsWith(".drawio.svg") && files.some((d) => d.path === f.path.slice(0, -4))));
    // Only one of Kasten's own files: a proposal kept, which is listed as what waits.
    if (seen.length === 0) continue;
    const { files: own, moved } = isMove(commit.summary) ? joinMoved(seen) : { files: seen, moved: [] };
    const subject = describeChange(commit.summary).subject;
    for (const file of own) {
      const path = nowAt.get(file.path) ?? file.path;
      page(path, own.length === 1 && subject ? subject : stem(path), commit.time).changes.push({ commit, file, others: own.length - 1 });
    }
    for (const [from, to] of moved) nowAt.set(from, nowAt.get(to) ?? to);
  }
  for (const p of proposals) {
    const at = millisOf(p.created) ?? 0;
    const path = p.target ? (nowAt.get(p.target.path) ?? p.target.path) : OTHER;
    page(path, p.target?.title ?? "Other changes", at).proposals.push(p);
  }
  return [...pages.values()].sort((a, b) => b.last - a.last || (a.path < b.path ? -1 : 1));
}

/** The line icon of a page that no list knows. */
export function iconFor(path: string): IconName {
  if (path === OTHER) return "history";
  return path.endsWith(".canvas") ? "board" : path.endsWith(".deck") ? "present" : path.endsWith(".drawio") ? "diagram" : /\.(md|markdown)$/.test(path) ? "page" : "attach";
}

/** One change as it is remembered when it was looked at: a commit that changed two pages is looked at on each. */
export const changeKey = (path: string, commit: string) => `${commit.slice(0, 16)}:${path}`;
