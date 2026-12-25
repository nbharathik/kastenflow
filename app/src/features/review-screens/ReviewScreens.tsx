// The daily and weekly review, and the review of one project (its path is
// `project:<folder>`). Each opens filled with what happened, read from the
// vault's own history, and changes nothing by being open. "Mark … done" notes
// the day in this window; "Save as note" writes a normal page, and only when
// pressed. A review not done is a date, "No weekly review since 3 Oct", never
// a failure.

import "./review.css";

import { useCallback, useMemo } from "react";

import { useToday } from "../../lib/use-today";
import { Button } from "../../ui/Button";
import { Segmented } from "../../ui/Segmented";
import { ViewFrame } from "../../ui/ViewFrame";
import { useWorkspace } from "../workspace/store";
import { periodOf, periodWords, type ReviewKind } from "./assemble";
import { heldKey } from "./held";
import { reviewedFolder } from "./place";
import { ProjectReview } from "./project/ProjectReview";
import { lastLine } from "./reminder";
import { ReviewBody } from "./ReviewBody";
import { saveReviewAsNote } from "./review-note";
import { markDone, useVaultReview } from "./review-prefs";
import { useHappened } from "./use-happened";
import { useReview } from "./use-review";
import { WeeklyReminder } from "./WeeklyReminder";

/** `path` is the kind of review: "weekly", `project:<folder>`, else the daily one. */
export function ReviewScreens({ path }: { path?: string }) {
  const folder = reviewedFolder(path);
  if (folder) return <ProjectReview key={folder} folder={folder} />;
  const kind = path === "weekly" ? "weekly" : "daily";
  return <VaultReview key={kind} kind={kind} />;
}

function VaultReview({ kind }: { kind: ReviewKind }) {
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const today = useToday();
  const period = useMemo(() => ({ ...periodOf(kind, today), kind }), [kind, today]);
  const read = useHappened({ since: kind === "weekly" ? "week" : "day", day: today });
  const { review, loading } = useReview(period);
  const [prefs, change] = useVaultReview();
  const weekly = kind === "weekly";
  const done = prefs.last[kind] === today;
  const title = weekly ? "Weekly review" : "Daily review";
  const hideHighlights = useCallback(() => change({ highlights: false }), [vault]);

  const markReviewed = () => {
    const before = markDone(kind, today);
    const mark = (day: typeof before) => () => {
      markDone(kind, day);
      return true;
    };
    useWorkspace.getState().toast(`Marked the ${kind} review done for today`, { label: "Undo", run: mark(before), again: mark(today) });
  };

  const kinds = useMemo(
    () => (
      <Segmented
        label="Kind of review"
        value={kind}
        onChange={(next) => useWorkspace.getState().go({ view: "reviews", path: next })}
        choices={[
          { value: "daily", label: "Daily" },
          { value: "weekly", label: "Weekly" },
        ]}
      />
    ),
    [kind],
  );

  return (
    <ViewFrame title={title} width="page" className="kasten-review" middle={kinds}>
      <p className="kasten-review-sub">
        {periodWords(period)}. <span className="kasten-review-last">{lastLine(kind, prefs.last[kind], today)}.</span>
      </p>
      <ReviewBody
        held={heldKey(vault, kind, period.to)}
        title={title}
        period={period}
        read={read}
        review={review}
        loading={loading}
        highlights={prefs.highlights}
        onHideHighlights={hideHighlights}
        foot={(note) => (
          <>
            <Button tone="primary" onClick={() => void saveReviewAsNote(note(), period)}>
              Save as note
            </Button>
            <Button disabled={done} onClick={markReviewed}>
              {done ? "Marked done today" : `Mark the ${kind} review done`}
            </Button>
          </>
        )}
      />
      {weekly && <WeeklyReminder />}
      {!prefs.highlights && (
        <button type="button" className="kasten-review-link mt-3" onClick={() => change({ highlights: true })}>
          Show highlights to revisit
        </button>
      )}
    </ViewFrame>
  );
}
