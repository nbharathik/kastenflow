// The review of one project: what happened in it since it was last reviewed
// (or in a week), its open ends and what is next. It saves into the project
// and marks it reviewed, with the day to look at it again.

import { useEffect, useId, useMemo, useState } from "react";

import { addDays, isDay } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";
import { Button } from "../../../ui/Button";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { EmptyState } from "../../../ui/States";
import { ViewFrame } from "../../../ui/ViewFrame";
import type { Later } from "../../inbox/queue";
import { iconOf, titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { dayWords, periodWords, type ReviewPeriod } from "../assemble";
import { heldKey, hold, useHeld } from "../held";
import { projectPage, projectReviewPlace } from "../place";
import { ReviewBody } from "../ReviewBody";
import { reviewTitle } from "../review-note";
import { useHappened } from "../use-happened";
import { useReview } from "../use-review";
import { markReviewed, saveProjectReview } from "./pieces";
import { refOfNote } from "./refs";

const AGAIN: { value: Later | ""; label: string }[] = [
  { value: "", label: "no day set" },
  { value: "week", label: "in a week" },
  { value: "month", label: "in a month" },
];

export function ProjectReview({ folder }: { folder: string }) {
  const there = useWorkspace((s) => projectPage(folder, s.notes) !== undefined);
  if (there) return <Screen folder={folder} />;
  return (
    <ViewFrame title="Review of a project" width="page" className="kasten-review">
      <EmptyState icon="project" title="This project is no longer here" action={{ label: "Projects", run: () => useWorkspace.getState().go({ view: "projects" }) }} />
    </ViewFrame>
  );
}

function Screen({ folder }: { folder: string }) {
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const note = useWorkspace((s) => projectPage(folder, s.notes))!;
  const project = useMemo(() => refOfNote(note), [note]);
  const title = titleOf(note);
  const today = useToday();
  const held = heldKey(vault, projectReviewPlace(folder).path!, today);
  const from = useHeld(held, (h) => h.from);
  const last = project.lastReview && isDay(project.lastReview) && project.lastReview <= today ? project.lastReview : null;
  // Marking it reviewed starts the next review: this one goes on showing the days it began with.
  const read = useHappened({ since: from !== null && last !== null && last > from ? from : "review", project: folder, day: today });
  const answered = read.happened?.from;
  useEffect(() => {
    if (from === null && answered) hold(held, { from: answered });
  }, [from, answered, held]);

  const first = answered ?? from ?? last ?? addDays(today, -6);
  const to = read.happened?.to ?? today;
  const period = useMemo((): ReviewPeriod => ({ kind: "project", from: first, to, today }), [first, to, today]);
  const { review, loading } = useReview(period, folder);
  const [again, setAgain] = useState<Later | "">("");
  const againId = useId();
  const path = useMemo(() => [{ id: note.path, label: title, icon: <IconOrEmoji icon={iconOf(note)} /> }], [note, title]);
  const done = last === today && again === "";

  return (
    <ViewFrame title={`Review of ${title}`} width="page" className="kasten-review" path={path}>
      <p className="kasten-review-sub">
        {periodWords(period)}. <span className="kasten-review-last">{last ? `Last reviewed ${dayWords(last, today)}.` : "Not reviewed yet."}</span>
      </p>
      <ReviewBody
        held={held}
        title={`Review of ${title}`}
        period={period}
        read={read}
        review={review}
        loading={loading}
        project={{ folder, title }}
        foot={(body) => (
          <>
            <Button tone="primary" onClick={() => void saveProjectReview(project, reviewTitle(period, useWorkspace.getState().notes, title), body(), again || null)}>
              Save as note
            </Button>
            <Button disabled={done} onClick={() => void markReviewed(project, again || null)}>
              {done ? "Reviewed today" : "Mark reviewed"}
            </Button>
            <span className="kasten-review-again">
              <label htmlFor={againId}>Next review</label>
              <select id={againId} className="ui-btn ui-dropdown" value={again} onChange={(event) => setAgain(event.target.value as Later | "")}>
                {AGAIN.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </span>
          </>
        )}
      />
    </ViewFrame>
  );
}
