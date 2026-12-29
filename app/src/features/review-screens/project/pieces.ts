// What can be done to a project from a card, the overview, the project page and
// the review screens: pin the task it does next, mark it reviewed (and say when
// to review it again), and write a dated update or a review. Each goes through the core's
// project op (`setProjectState`, one commit) or the page gallery's own create,
// and says what it did in a notice whose Undo puts back exactly what it
// replaced.

import { dayFrom, shortDay } from "../../../lib/dates";
import type { ProjectStateChange } from "../../../lib/vault/project-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { focusPageSoon } from "../../../shell/sidebar/focus-page";
import { laterDay, type Later } from "../../inbox/queue";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import type { ProjectRef } from "./refs";
import { still, untouched, type Say } from "../../workspace/undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The project's open task notes, the soonest due first: what it could do next. */
export function openTasksOf(notes: readonly NoteMeta[], folder: string): NoteMeta[] {
  const due = (n: NoteMeta) => (typeof n.props.due === "string" ? n.props.due : "9999-12-31");
  return notes
    .filter((n) => n.kind !== "template" && n.project === folder && n.tags.some((t) => t.toLowerCase() === "task") && String(n.props.status ?? "").trim().toLowerCase() !== "done")
    .sort((a, b) => due(a).localeCompare(due(b)) || titleOf(a).localeCompare(titleOf(b)));
}

/** Changes the project's state and takes the page into the list; null when the core refused, which the window has said. */
async function change(project: ProjectRef, state: ProjectStateChange, say: Say = useWorkspace.getState().toast): Promise<NoteMeta | null> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return null;
  try {
    const { meta } = await client.setProjectState(project.path, state);
    noteChanged(meta);
    return meta;
  } catch (err) {
    say(message(err), "failed");
    return null;
  }
}

/** The notice for a changed state, with an Undo that puts `before` back while the page still says what `saved` does. */
function offerUndo(text: string, project: ProjectRef, saved: NoteMeta, before: ProjectStateChange, after: ProjectStateChange): void {
  const state = (n: NoteMeta) => [n.props.next_action, n.props.last_review, n.props.review_after];
  useWorkspace.getState().toast(text, { label: "Undo", run: (say) => change(project, before, say), fits: () => still(saved, state), again: (say) => change(project, after, say) });
}

/** Pins `task` as the note the project does next (null: no next action). */
export async function setNextAction(project: ProjectRef, task: Pick<NoteMeta, "path" | "title"> | null): Promise<boolean> {
  const before = project.nextActionId;
  const after = { nextAction: task ? task.path : null };
  const saved = await change(project, after);
  if (!saved) return false;
  const text = task ? `“${task.title}” is the next action of “${project.title}”` : `Cleared the next action of “${project.title}”`;
  offerUndo(text, project, saved, { nextAction: before }, after);
  return true;
}

/** Marks the project reviewed today and clears the day its review was due, or sets the next one. */
export async function markReviewed(project: ProjectRef, next: Later | null = null): Promise<boolean> {
  const day = dayFrom(0);
  const again = next ? laterDay(next, day) : null;
  const after = { reviewed: day, reviewAfter: again };
  const saved = await change(project, after);
  if (!saved) return false;
  const text = again ? `Reviewed “${project.title}”; its next review is ${shortDay(again)}` : `Marked “${project.title}” as reviewed`;
  offerUndo(text, project, saved, { reviewed: project.lastReview, reviewAfter: project.reviewAfter }, after);
  return true;
}

/** Takes the day the project's review is due away, leaving the last review as it was. */
export async function clearReviewDay(project: ProjectRef): Promise<boolean> {
  const after = { reviewAfter: null };
  const saved = await change(project, after);
  if (!saved) return false;
  offerUndo(`“${project.title}” has no review day now`, project, saved, { reviewAfter: project.reviewAfter }, after);
  return true;
}

/** Writes today's update page in the project, from the update template, opens it and marks the project reviewed today. */
export async function newProjectUpdate(project: ProjectRef): Promise<boolean> {
  const workspace = useWorkspace.getState();
  const day = dayFrom(0);
  const page = await workspace.create({ kind: "page", title: `Update ${day}`, project: project.folder, template: "project-update", date: day }, true);
  if (!page) return false;
  // A page made and a state that would not change leave the page: the notice says so.
  // A review that was due is done with it; a day still to come stays.
  const due = project.reviewAfter !== null && project.reviewAfter <= day;
  const reviewed = await change(project, { reviewed: day, ...(due && { reviewAfter: null }) });
  focusPageSoon(page.meta.title, "blank");
  const text = reviewed ? `Made the update for “${project.title}” and marked it reviewed` : `Made the update for “${project.title}”`;
  workspace.toast(text, {
    label: "Undo",
    run: async (say) => {
      if (!(await useWorkspace.getState().trash(page.meta.path, true, say))) return false;
      if (reviewed) await change(project, { reviewed: project.lastReview, ...(due && { reviewAfter: project.reviewAfter }) });
      return true;
    },
    fits: () => untouched(page),
  });
  return true;
}

/** Writes a review of the project as a page in it, opens it and marks the project reviewed today, with the day it is next due when one was chosen. One Undo takes both back. */
export async function saveProjectReview(project: ProjectRef, title: string, body: string, next: Later | null = null): Promise<boolean> {
  const workspace = useWorkspace.getState();
  const day = dayFrom(0);
  const page = await workspace.create({ kind: "page", title, project: project.folder, tags: ["review"], props: { review: "project", date: day }, body }, true);
  if (!page) return false;
  // The page stays when the project would not be marked: the notice says so.
  const reviewed = await change(project, { reviewed: day, reviewAfter: next ? laterDay(next, day) : null });
  workspace.toast(reviewed ? `Saved the review of “${project.title}” and marked it reviewed` : `Saved the review of “${project.title}”`, {
    label: "Undo",
    run: async (say) => {
      if (!(await useWorkspace.getState().trash(page.meta.path, true, say))) return false;
      if (reviewed) await change(project, { reviewed: project.lastReview, reviewAfter: project.reviewAfter });
      return true;
    },
    fits: () => untouched(page),
  });
  return true;
}
