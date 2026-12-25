// Where a review stands: the path of the "reviews" view is "daily" (or
// nothing), "weekly", or `project:<folder>` for what happened in one project.
// Kept small, as tabs are named by it before a review is ever opened.

import type { NoteMeta } from "../../lib/vault/types";
import type { Place } from "../workspace/tabs";

const PROJECT = "project:";

/** The review of the project in this folder. */
export const projectReviewPlace = (folder: string): Place => ({ view: "reviews", path: PROJECT + folder });

/** The project folder a review's path names; null for the daily and the weekly one. */
export const reviewedFolder = (path: string | undefined): string | null => (path?.startsWith(PROJECT) ? path.slice(PROJECT.length) || null : null);

/** The page of the project in this folder. */
export const projectPage = (folder: string, notes: readonly NoteMeta[]): NoteMeta | undefined => notes.find((n) => n.kind === "project" && n.project === folder);

/** Whether a review can still open here: a project's only while there is one. */
export function isReviewPath(path: string, notes: readonly NoteMeta[]): boolean {
  if (path === "daily" || path === "weekly") return true;
  const folder = reviewedFolder(path);
  return folder !== null && projectPage(folder, notes) !== undefined;
}

/** What the review at `path` is called. */
export function reviewName(path: string | undefined, notes: readonly NoteMeta[]): string {
  const folder = reviewedFolder(path);
  if (folder) return `Review of ${projectPage(folder, notes)?.title || folder}`;
  return path === "weekly" ? "Weekly review" : "Daily review";
}
