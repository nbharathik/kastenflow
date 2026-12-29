// What an agent did in one session, told page by page, with Keep and Undo for
// one change, for a page and for everything. The Agents view and History both
// show a session with this.

import "../../review/review.css";
import "./story.css";

import { useEffect, useMemo, useRef, useState } from "react";

import type { CommitInfo } from "../../../lib/vault/types";
import { Disclosure } from "../../../ui/Disclosure";
import { Wait } from "../../../ui/Wait";
import { Words } from "../../../ui/Words";
import { useDecisions } from "../../review/decide";
import { useReview } from "../../review/store";
import { BUTTON, Callout, ConfirmBar, QUIET } from "../../review/ui";
import { UndoOutcome } from "../../review/UndoOutcome";
import { count } from "../../review/words";
import { useWorkspace } from "../../workspace/store";
import { useLookedAt } from "./looked-at";
import { changeKey, type StoryPage } from "./pages";
import { leftOn, StoryPageRow, type PageRowProps } from "./StoryPageRow";
import { ALL, useSteer } from "./use-steer";
import { useStory } from "./use-story";

interface SessionStoryProps {
  session: string;
  /** The agent's name for itself. */
  client: string;
  /** After an undo or a decision. */
  onChanged?: () => void | Promise<void>;
  /** Without the line that says how much there is, where the place around it says so. */
  compact?: boolean;
  /** The history, when the caller has read it. */
  log?: CommitInfo[];
  /** How many commits the session has, when the caller knows. */
  commits?: number;
}

const NONE: readonly string[] = [];

export function SessionStory({ session, client, onChanged, compact = false, log, commits: known }: SessionStoryProps) {
  const vault = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const story = useStory(session, log, known);
  const { states, decide } = useDecisions();
  const label = vault?.label ?? "";
  const kept = useLookedAt((s) => s.vaults[label]) ?? NONE;
  const looked = useMemo(() => new Set(kept), [kept]);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLElement>(null);
  const { pages, undone } = story;

  const steer = useSteer(
    session,
    client,
    () => (pages ?? []).map((p) => p.path).filter(Boolean),
    async () => {
      await story.reload();
      await onChanged?.();
    },
  );

  // A proposal may have come since the queue was last read.
  useEffect(() => {
    void useReview.getState().refresh();
  }, [session]);

  // Keep and Undo take away the button that was pressed; the keyboard goes on at the next page then.
  const lost = useRef<string | null>(null);
  useEffect(() => {
    const from = lost.current;
    if (from === null || steer.busy !== null || !box.current) return;
    lost.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const rows = [...box.current.querySelectorAll<HTMLElement>("[data-story-page]")];
    const row = rows.find((r) => r.dataset.storyPage === from) ?? rows[0];
    (row?.querySelector<HTMLElement>("button") ?? box.current).focus({ preventScroll: true });
  });

  if (pages === null) {
    if (story.error === null) return <Wait className="py-3 text-13 text-muted" label="Reading what it did" />;
    return (
      <Callout tone="bad" icon="alert" role="alert">
        <p>Could not read what it did: {story.error}</p>
        <button type="button" className={`${BUTTON} mt-2`} onClick={() => void story.reload()}>
          Try again
        </button>
      </Callout>
    );
  }

  const isDone = (page: StoryPage) => page.proposals.length === 0 && leftOn(page, undone, looked).length === 0;
  // A page whose undo has something to say stays where it was asked for.
  const now = pages.filter((p) => !isDone(p) || steer.outcome?.at === p.path);
  const done = pages.filter((p) => !now.includes(p));
  const left = pages.flatMap((p) => leftOn(p, undone, looked).map((c) => ({ key: changeKey(p.path, c.commit.id), commit: c.commit.id })));
  const commits = new Set(pages.flatMap((p) => p.changes.map((c) => c.commit.id)));
  const canUndo = story.toUndo;
  const byPath = new Map(notes.map((n) => [n.path, n]));

  const nextAfter = (path: string) => {
    const at = now.findIndex((p) => p.path === path);
    return (now[at + 1] ?? now[at - 1])?.path ?? path;
  };
  const row = (page: StoryPage): PageRowProps => ({
    page,
    note: byPath.get(page.path),
    // The only page there is needs no click to be seen.
    open: toggled[page.path] ?? (now.length === 1 && now[0] === page),
    onToggle: (path) => setToggled((t) => ({ ...t, [path]: !(t[path] ?? (now.length === 1 && now[0] === page)) })),
    undone,
    looked,
    steer: {
      ...steer,
      undoPage: (path, title) => {
        lost.current = nextAfter(path);
        return steer.undoPage(path, title);
      },
      undoCommits: (at, ids, title) => {
        lost.current = page.path;
        return steer.undoCommits(at, ids, title);
      },
    },
    onLook: (keys, look) => {
      lost.current = leftOn(page, undone, looked).length <= keys.length ? nextAfter(page.path) : page.path;
      useLookedAt.getState().set(label, keys, look);
    },
    single: vault?.kind === "vault",
    states,
    onDecide: (proposal, verb) => {
      lost.current = page.path;
      void decide(proposal, verb).then(async (ok) => {
        if (!ok) return;
        await story.reload();
        await onChanged?.();
      });
    },
    onOpen: (path) => useWorkspace.getState().openPath(path),
  });

  const waits = pages.reduce((n, p) => n + p.proposals.length, 0);
  const says = [`${count(commits.size, "change")} on ${count(pages.length, "page")}`, left.length > 0 && left.length < commits.size && `${left.length} to look at`, waits > 0 && `${waits} waiting for you`].filter(Boolean).join(" · ");
  const empty = pages.length === 0;
  return (
    <section ref={box} tabIndex={-1} className="kasten-story" aria-label={`What ${client} changed`}>
      {(!empty || canUndo > 0) && (
        <div className="kasten-story-bar">
          <span>{compact || empty ? "" : says}</span>
          {left.length > 0 && (
            <button type="button" className={QUIET} disabled={steer.busy !== null} title="You have looked at all of it: it folds away here. The pages stay as they are" onClick={() => useLookedAt.getState().set(label, left.map((l) => l.key), true)}>
              Keep all
            </button>
          )}
          {canUndo > 0 && !asking && (
            <button type="button" className={BUTTON} disabled={steer.busy !== null} onClick={() => setAsking(true)}>
              <Words room="Undo session">{steer.busy === ALL ? "Undoing…" : "Undo session"}</Words>
            </button>
          )}
        </div>
      )}
      {asking && (
        <div className="mb-3">
          <ConfirmBar
            title="Undo this session?"
            detail={`Reverts this session's ${count(canUndo, "change")} as new commits. Later edits you made are kept; if one conflicts the undo stops and tells you.`}
            confirm="Undo session"
            onConfirm={() => {
              setAsking(false);
              void steer.undoAll();
            }}
            onCancel={() => setAsking(false)}
          />
        </div>
      )}
      {steer.outcome?.at === ALL && (
        <div className="mb-3">
          <UndoOutcome outcome={steer.outcome.said} />
        </div>
      )}
      {story.error !== null && <p className="kasten-story-quiet">Could not read it again: {story.error}</p>}
      {empty && story.older === 0 && <p className="kasten-story-quiet py-2">It changed nothing.</p>}
      {empty && story.older !== 0 && <p className="kasten-story-quiet py-2">Its changes are older than the ones read so far.</p>}
      {!empty && now.length === 0 && <p className="kasten-story-quiet py-2">{left.length === 0 && [...commits].some((id) => !undone.has(id)) ? "You have looked at everything here." : "Everything here was undone."}</p>}
      {now.length > 0 && (
        <ul>
          {now.map((page) => (
            <StoryPageRow key={page.path} {...row(page)} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <Disclosure className="mt-2" title="Kept or undone" meta={count(done.length, "page")}>
          <ul>
            {done.map((page) => (
              <StoryPageRow key={page.path} {...row(page)} />
            ))}
          </ul>
        </Disclosure>
      )}
      {story.older !== 0 && (
        <button type="button" className={`${QUIET} mt-2`} onClick={story.readOlder}>
          {story.older === null ? "Look further back" : `Show ${count(story.older, "older change")}`}
        </button>
      )}
    </section>
  );
}
