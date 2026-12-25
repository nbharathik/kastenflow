// What every review has under its name, in one calm column: what happened,
// the open ends, what lies ahead, a few questions, and the buttons that save
// it. Reading it changes nothing; the ticks say what the note will hold.

import "../dashboard/dashboard.css";
import "./review.css";

import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from "react";

import { Icon } from "../../ui/Icon";
import { Wait } from "../../ui/Wait";
import { SeeAll } from "../dashboard/Minis";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import type { Review, ReviewPeriod } from "./assemble";
import { loadHidden, useHiddenStore } from "../hidden-from-ai/store";
import { heldNow, hold, useHeld } from "./held";
import { QUESTIONS, Questions, Summary } from "./Questions";
import { ReviewList } from "./ReviewList";
import { reviewMarkdown } from "./review-note";
import { aheadGroups, happenedGroups, keptOf, openGroups, ownMoves, type ReviewRow } from "./rows";
import { sendable } from "./sendable";
import { SummaryButton } from "./SummaryButton";
import type { HappenedRead } from "./use-happened";

const ChangeDialog = lazy(() => import("./ChangeDialog").then((m) => ({ default: m.ChangeDialog })));

const toTasks = <SeeAll label="Tasks" run={() => useWorkspace.getState().go({ view: "tasks" })} />;

interface ReviewBodyProps {
  /** Where the choices and answers are held (held.ts). */
  held: string;
  title: string;
  period: ReviewPeriod;
  read: HappenedRead;
  review: Review;
  /** The to-dos or the projects are still being read. */
  loading: boolean;
  project?: { folder: string; title: string };
  /** Highlights to revisit show; `onHideHighlights` puts them away. */
  highlights?: boolean;
  onHideHighlights?(): void;
  /** The buttons that save it and mark it done; `note` writes the note as it stands. */
  foot(note: () => string): ReactNode;
}

export function ReviewBody({ held, title, period, read, review, loading, project, highlights = false, onHideHighlights, foot }: ReviewBodyProps) {
  const { happened } = read;
  const out = useHeld(held, (h) => h.out);
  const past = useMemo(() => happenedGroups(happened, review, period), [happened, review, period]);
  const open = useMemo(() => openGroups(happened, review, period.today), [happened, review, period.today]);
  const ahead = useMemo(() => aheadGroups(review, period, highlights), [review, period, highlights]);
  const moves = ownMoves(happened);
  const [change, setChange] = useState<(ReviewRow & { commit: string }) | null>(null);
  const seeChange = useCallback((row: ReviewRow) => row.commit !== null && setChange({ ...row, commit: row.commit }), []);

  // Written when asked for, from what is on the screen and the words as they are by then.
  const write = (summary: string | null, groups = kept()) => {
    const { answers } = heldNow(held);
    const questions = QUESTIONS[period.kind].map((question) => ({ question, text: answers[question] ?? "" }));
    return reviewMarkdown({ period, groups, answers: questions, summary, project: project && { ...project, moves } }, useWorkspace.getState().notes);
  };
  const kept = () => keptOf([...past, ...ahead, ...open], out);
  // For the AI: what is hidden from it is read again first, as a page may have been hidden a moment ago.
  const forAi = async () => {
    await loadHidden();
    const { groups, from } = sendable(kept(), useHiddenStore.getState().paths, project?.folder);
    return { markdown: write(null, groups), from };
  };

  const openAsides = useMemo(() => ({ overdue: toTasks }), []);
  const aheadAsides = useMemo(
    () => ({
      due: toTasks,
      highlights: onHideHighlights && (
        <button type="button" className="kasten-dash-action" onClick={onHideHighlights}>
          Hide
        </button>
      ),
    }),
    [onHideHighlights],
  );

  const waiting = loading || read.loading;
  const quiet = !waiting && read.error === null && past.length + open.length + ahead.length + moves.length === 0;
  const lists = [
    { name: "What happened", groups: past, asides: undefined },
    { name: "Open ends", groups: open, asides: openAsides },
    { name: "Ahead", groups: ahead, asides: aheadAsides },
  ];
  const first = lists.find((l) => l.groups.length > 0);

  return (
    <>
      <Summary held={held} />
      {read.error !== null && (
        <p role="alert" className="kasten-review-trouble">
          <Icon name="alert" className="size-4 shrink-0" />
          <span>What happened could not be read: {read.error}</span>
          <button type="button" className="kasten-review-link" onClick={read.retry}>
            Try again
          </button>
        </p>
      )}
      {quiet && (
        <div className="kasten-review-quiet">
          <Icon name="sparkle" className="size-6 text-muted" />
          <p className="text-14 font-medium">Nothing needs a look.</p>
          <p className="text-13 text-muted">Nothing changed, and nothing is waiting or due.</p>
        </div>
      )}
      {lists.map((list, i) => {
        const here = i === 0 && !quiet;
        if (list.groups.length === 0 && !here) return null;
        return (
          <section key={list.name} className={`kasten-review-part${list.name === "Ahead" ? " is-quiet" : ""}`} aria-label={list.name}>
            <h2>{list.name}</h2>
            {here && moves.length > 0 && <p className="kasten-review-note">{moves.join(" · ")}</p>}
            {list.groups.length > 0 && <ReviewList label={list.name} held={held} groups={list.groups} main={list === first} onSeeChange={seeChange} asides={list.asides} />}
            {here && <HappenedNotes read={read} none={list.groups.length === 0 && moves.length === 0} />}
          </section>
        );
      })}
      <Questions held={held} questions={QUESTIONS[period.kind]} />
      <footer className="kasten-review-foot">
        {foot(() => write(heldNow(held).summary))}
        <SummaryButton title={title} review={forAi} onSummary={(text) => hold(held, { summary: text })} />
      </footer>
      {change && (
        <Suspense fallback={null}>
          <ChangeDialog row={change} onClose={() => setChange(null)} />
        </Suspense>
      )}
    </>
  );
}

/** The few words under what happened: that it is being read, that there was nothing, what went to the trash, and that history is off. */
function HappenedNotes({ read: { happened, loading, error }, none }: { read: HappenedRead; none: boolean }) {
  if (loading) return <Wait label="Looking back" className="kasten-review-note" />;
  return (
    <>
      {none && error === null && <p className="kasten-review-note">Nothing was written or changed in this time.</p>}
      {happened && happened.trashed > 0 && (
        <p className="kasten-review-note">
          {happened.trashed.toLocaleString()} went to the trash.{" "}
          <button type="button" className="kasten-review-link" onClick={() => useWorkspace.getState().go({ view: "trash" })}>
            Show the trash
          </button>
        </p>
      )}
      {happened && !happened.history && (
        <p className="kasten-review-note">
          History is off, so what was ticked and what agents did is not known.{" "}
          <button type="button" className="kasten-review-link" onClick={() => openSettingsAt({ group: "history", row: "history.history" })}>
            Turn it on
          </button>
        </p>
      )}
    </>
  );
}
