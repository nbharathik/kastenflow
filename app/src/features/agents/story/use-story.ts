// Reads what a session did: its commits from the history, the files each one
// changed, a batch at a time, and which are undone.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CommitInfo } from "../../../lib/vault/types";
import { filesOfAll } from "../../review/changed-files";
import { sessionCommits, undoneIds } from "../../review/group";
import { message, useReview } from "../../review/store";
import { useWorkspace } from "../../workspace/store";
import { storyPages, type ReadCommit, type StoryPage } from "./pages";

/** Commits of the whole history looked through for the session's, and how many more each time. */
const LOOK_BACK = 300;
/** Commits of the session read at first, and how many more each time. */
export const BATCH = 60;

export interface Story {
  /** Null until the first read. */
  pages: StoryPage[] | null;
  undone: ReadonlySet<string>;
  /** Commits undoing all of it would take back, those not read among them where their number is known. */
  toUndo: number;
  error: string | null;
  /** Older changes of it that are not shown yet; `null` when nobody knows whether there are. */
  older: number | null;
  readOlder(): void;
  reload(): Promise<void>;
}

/** `log`: the history as the caller has read it, so it is not read twice; `count`: how many commits the session has, when the caller knows. */
export function useStory(session: string, log?: CommitInfo[], count?: number): Story {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const waiting = useReview((s) => s.proposals);
  const [own, setOwn] = useState<CommitInfo[] | null>(null);
  const [found, setFound] = useState<number | undefined>(undefined);
  const [back, setBack] = useState(LOOK_BACK);
  const [batch, setBatch] = useState(BATCH);
  const [read, setRead] = useState<ReadCommit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reads = useRef(0);
  const given = log !== undefined && back === LOOK_BACK;
  const commits = given ? log : own;

  const reload = useCallback(async () => {
    if (!client || given) return;
    const at = ++reads.current;
    try {
      const list = await client.history(null, back);
      // Only a history that goes on past what was read can hold more of the session.
      const known = list.length < back ? undefined : (await client.sessions()).find((s) => s.id === session)?.commits;
      if (at !== reads.current) return;
      setOwn(list);
      setFound(known);
      setError(null);
    } catch (err) {
      if (at === reads.current) setError(message(err));
    }
  }, [client, given, back, session]);

  // Again when the notes change: the agent may be at work while its story is open.
  useEffect(() => {
    void reload();
  }, [reload, notes]);
  useEffect(() => () => void (reads.current += 1), []);

  const mine = useMemo(() => (commits ? sessionCommits(commits, session) : null), [commits, session]);
  useEffect(() => {
    if (!client || !mine) return;
    let live = true;
    const shown = mine.slice(0, batch);
    void filesOfAll(client, shown.map((c) => c.id)).then((files) => live && setRead(shown.map((commit, i) => ({ commit, files: files[i]! }))));
    return () => {
      live = false;
    };
  }, [client, mine, batch]);

  const proposals = useMemo(() => waiting.filter((p) => p.session === session), [waiting, session]);
  const pages = useMemo(() => (read ? storyPages(read, proposals) : null), [read, proposals]);
  const undone = useMemo(() => undoneIds(commits ?? []), [commits]);
  const hidden = mine ? Math.max(0, mine.length - batch) : 0;
  const total = count ?? found;
  const more = commits !== null && mine !== null && commits.length >= back && (total === undefined || total > mine.length);
  return {
    pages,
    undone,
    toUndo: Math.max(total ?? 0, mine?.length ?? 0) - (mine?.filter((c) => undone.has(c.id)).length ?? 0),
    error,
    older: hidden > 0 ? hidden : more ? null : 0,
    readOlder: () => (hidden > 0 ? setBatch((n) => n + BATCH) : setBack((n) => n * 2)),
    reload,
  };
}
