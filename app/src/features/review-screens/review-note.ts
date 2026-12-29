// "Save as note": a review written out as an ordinary page, only when asked,
// with only what was kept. The page holds links and plain bullets, never a
// to-do line or a day mark, whoever wrote the words: saving a review makes no
// new to-do and puts nothing on the calendar.

import { isDay, longDay, shortDay } from "../../lib/dates";
import { todoName } from "../../lib/repeat";
import type { NoteFile, NoteMeta } from "../../lib/vault/types";
import { linkFor } from "../workspace/links";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { withoutPageEnding } from "../../lib/vault/note-name";
import { periodWords, type DueItem, type ReviewKind, type ReviewPeriod } from "./assemble";
import { markDone } from "./review-prefs";
import { countWords, handWords, inboxWords, type ReviewGroup, type ReviewRow } from "./rows";
import { untouched } from "../workspace/undo";

const KIND_WORD = { daily: "Daily", weekly: "Weekly" } as const;

/** The groups that are open ends: one section at the end of the note. */
const OPEN = new Set<ReviewGroup["id"]>(["overdue", "inbox", "begun", "reviews"]);
/** Pages named for one agent; the rest are counted. */
const PAGES_NAMED = 12;

/** The page's title: the last day, then the kind (or the project), so that a narrow list still tells one from the next; with a number when the name is taken. */
export function reviewTitle(period: ReviewPeriod, notes: readonly Pick<NoteMeta, "title">[], project?: string): string {
  const base = period.kind === "project" ? `${period.to} Review of ${project ?? "the project"}` : `${period.to} ${KIND_WORD[period.kind]} review`;
  const taken = new Set(notes.map((n) => n.title.toLowerCase()));
  for (let n = 1; ; n++) {
    const title = n === 1 ? base : `${base} (${n})`;
    if (!taken.has(title.toLowerCase())) return title;
  }
}

/** `text` with nothing in it that is a to-do or lands on the calendar: a checkbox goes, a day stays as its words. */
export function withoutMarks(text: string): string {
  return text
    .replace(/^([ \t>]*(?:[-*+]|\d+[.)])[ \t]+)(?:\[[ xX]\](?:[ \t]+|$))+/gm, "$1")
    .replace(/!?\[\[\s*(\d{4}-\d{2}-\d{2})\s*(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, day: string, shown?: string) => shown?.trim() || day)
    .replace(/(?:@|📅\s*)(?=\d{4}-\d{2}-\d{2})/gu, "");
}

export interface NoteParts {
  period: ReviewPeriod;
  /** Only what was kept (`keptOf`). */
  groups: readonly ReviewGroup[];
  /** The questions in their order; those without an answer are left out. */
  answers: readonly { question: string; text: string }[];
  summary: string | null;
  /** The project a project's review is of. */
  project?: { folder: string; title: string; /** How it moved, a few words each. */ moves?: readonly string[] };
}

/** The review as Markdown: the period, the summary, the answers, what happened, what is next, and the open ends last. Sections with nothing in them are left out. */
export function reviewMarkdown({ period, groups, answers, summary, project }: NoteParts, notes: readonly NoteMeta[]): string {
  const from = { path: "", project: project?.folder ?? null };
  // A page that is not among the notes (a whiteboard, a deck) is named, not linked.
  const link = (path: string, title: string): string => {
    const note = noteAt(notes, path);
    if (!note) return title;
    // A journal page's title is its day, and a link to a day is a mark on the calendar: its path is not.
    return isDay(note.title.trim()) ? `[[${withoutPageEnding(note.path)}|${longDay(note.title.trim())}]]` : linkFor(note, notes, from);
  };
  const lines = { link, single: period.from === period.to };
  const head = project ? `Review of ${link(`projects/${project.folder}/_project.md`, project.title)} for` : `${KIND_WORD[period.kind === "weekly" ? "weekly" : "daily"]} review for`;
  const moves = project?.moves ?? [];
  const parts: string[] = [`${head} ${periodWords(period)}.`];
  if (moves.length > 0) parts.push(`${moves.join(", ")}.`);
  if (summary?.trim()) parts.push(`## Summary\n\n${summary.trim()}`);
  for (const { question, text } of answers) if (text.trim()) parts.push(`## ${question}\n\n${text.trim()}`);
  for (const group of groups) {
    if (!OPEN.has(group.id) && group.rows.length > 0) parts.push(`## ${group.name} (${group.rows.length})\n\n${group.rows.map((row) => `- ${lineOf(row, group.id, lines)}`).join("\n")}`);
  }
  const open = groups.filter((g) => OPEN.has(g.id)).flatMap((g) => g.rows.map((row) => `- ${lineOf(row, g.id, lines)}`));
  if (open.length > 0) parts.push(`## Open ends\n\n${open.join("\n")}`);
  if (parts.length === 1) parts.push("Nothing needed attention.");
  return `${withoutMarks(parts.join("\n\n"))}\n`;
}

type Link = (path: string, title: string) => string;

function lineOf(row: ReviewRow, group: ReviewGroup["id"], { link, single }: { link: Link; single: boolean }): string {
  const { source } = row;
  const on = (day: string) => (single ? null : shortDay(day));
  const say = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(", ");
  switch (source.is) {
    case "page": {
      const { page } = source;
      const name = link(page.path, titleOf(page));
      if (group === "begun") return say(name, "begun and left");
      return say(name, page.what === "moved" ? "moved" : page.what === "properties" && "properties", handWords(page), group !== "journal" && on(page.day));
    }
    case "todo": {
      const { todo } = source;
      const by = todo.agent && `by ${todo.agent}`;
      if (todo.task) return `Finished ${say(link(todo.path, todo.title || todo.text), by, on(todo.day))}`;
      return `Ticked “${todoName(todo.text)}” in ${say(link(todo.path, todo.title), by, on(todo.day))}`;
    }
    case "project": {
      const { project } = source;
      const did = countWords(project).join(", ");
      return `${link(project.path, project.title || project.folder)}${did ? `: ${did}` : ""}${project.moves.length > 0 ? `${did ? "." : ":"} ${project.moves.join(", ")}` : ""}`;
    }
    case "agent": {
      const { agent, pages } = source;
      const more = pages.length - PAGES_NAMED;
      const what = say(...pages.slice(0, PAGES_NAMED).map((p) => link(p.path, p.title)), more > 0 && `and ${more} more`, agent.done > 0 && `${agent.done} done`);
      return what ? `${agent.client}: ${what}` : agent.client;
    }
    case "due":
      return dueLine(source.item, link);
    case "inbox":
      return inboxWords(source.count);
    case "review": {
      const { project } = source;
      return say(link(project.path, project.title), project.reviewAfter ? `review was due ${shortDay(project.reviewAfter)}` : "due for a review");
    }
    case "note":
      return link(source.note.path, titleOf(source.note));
  }
}

function dueLine(item: DueItem, link: Link): string {
  const due = `due ${shortDay(item.due)}`;
  return item.kind === "task" ? `${link(item.path, item.text)}, ${due}` : `${item.text}, ${due}, in ${link(item.path, item.where)}`;
}

/** Makes the page, opens it and marks the review done today; null when the page could not be made (the window has said why). Undo moves the page to the trash and puts the mark back. */
export async function saveReviewAsNote(body: string, period: ReviewPeriod & { kind: ReviewKind }): Promise<NoteFile | null> {
  const workspace = useWorkspace.getState();
  const note = await workspace.create({ kind: "page", title: reviewTitle(period, workspace.notes), tags: ["review"], props: { review: period.kind, date: period.to }, body }, true);
  if (!note) return null;
  const before = markDone(period.kind, period.today);
  useWorkspace.getState().toast(`Saved the ${period.kind} review as a note`, {
    label: "Undo",
    fits: () => untouched(note),
    run: async (say) => {
      if (!(await useWorkspace.getState().trash(note.meta.path, true, say))) return false;
      markDone(period.kind, before);
      return true;
    },
  });
  return note;
}
