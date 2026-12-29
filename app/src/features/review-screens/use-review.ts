// What a review screen shows beside what happened: what the window already holds (the note list),
// the to-dos the index found and the projects' summaries. Everything here is a
// read; the reads are the ones Home and the Projects hub already make.

import { useEffect, useMemo, useRef } from "react";

import { useTaskList } from "../dashboard/task-rows";
import { useSummaries } from "../projects/hub/use-summaries";
import { useWorkspace } from "../workspace/store";
import { assembleReview, type Review, type ReviewPeriod } from "./assemble";

export interface ReviewData {
  review: Review;
  /** The to-dos or the projects are still being read. */
  loading: boolean;
}

/** `project` is the folder of the one project looked at. Give the same `period` while its days are the same. */
export function useReview(period: ReviewPeriod, project?: string): ReviewData {
  const notes = useWorkspace((s) => s.notes);
  const tasks = useTaskList();
  const { list: projects, reload } = useSummaries();
  const review = useMemo(() => assembleReview({ period, notes, tasks, projects, project }), [period, notes, tasks, projects, project]);

  // A project marked reviewed changes its page: read the summaries again at once, as the revision counters do a moment later.
  const pages = notes
    .filter((n) => n.kind === "project")
    .map((n) => `${n.path}:${n.modified}`)
    .join("|");
  const seen = useRef(pages);
  useEffect(() => {
    if (seen.current === pages) return;
    seen.current = pages;
    reload();
  }, [pages, reload]);

  return { review, loading: tasks === null || projects === null };
}
