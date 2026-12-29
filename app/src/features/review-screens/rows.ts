// A review as groups of rows: what happened (from the vault's own history),
// the open ends, and what lies ahead. Each row says what it opens, the change
// behind it and what it came from, which is what the note is written from.
// Pure, so the screen and the note always say the same.

import { isoDay } from "../../lib/dates";
import { todoName } from "../../lib/repeat";
import type { ProjectSummary } from "../../lib/vault/project-types";
import type { Happened, HappenedAgent, HappenedPage, HappenedProject, HappenedTodo, NoteMeta } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import type { IconName } from "../../ui/icons";
import { iconOf, titleOf } from "../workspace/names";
import { dayWords, type DueItem, type Review, type ReviewPeriod } from "./assemble";
import { projectReviewPlace } from "./place";
import type { Place } from "../workspace/tabs";

export type GroupId = "written" | "changed" | "journal" | "done" | "projects" | "agents" | "overdue" | "inbox" | "begun" | "reviews" | "due" | "decisions" | "highlights";

/** What a row is about. */
export type Source =
  | { is: "page"; page: HappenedPage }
  | { is: "todo"; todo: HappenedTodo }
  | { is: "project"; project: HappenedProject }
  | { is: "agent"; agent: HappenedAgent; pages: readonly NamedPage[] }
  | { is: "due"; item: DueItem }
  | { is: "inbox"; count: number }
  | { is: "review"; project: ProjectSummary }
  | { is: "note"; note: NoteMeta };

export interface NamedPage {
  path: string;
  title: string;
}

export interface ReviewRow {
  id: string;
  title: string;
  /** An emoji or a line icon (ui/glyph.ts). */
  icon: string;
  /** Quiet facts, the day last. */
  facts: readonly string[];
  /** A second line, such as how a project moved. */
  detail?: string;
  /** A file of the vault, or a place. */
  opens: string | Place;
  /** The entry of the history with the change; null when there is none to see. */
  commit: string | null;
  source: Source;
}

export interface ReviewGroup {
  id: GroupId;
  name: string;
  rows: readonly ReviewRow[];
}

const FILE_ICONS: Record<string, IconName> = { deck: "present", diagram: "diagram" };

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Who did it, said only when an agent had a hand in it. */
export function handWords({ by, agents }: Pick<HappenedPage, "by" | "agents">): string | null {
  if (by === "you") return null;
  return `by ${by === "both" ? "you and " : ""}${agents.join(", ") || "an agent"}`;
}

/** "2 written", "3 changed", "1 done": what there was of each. */
export const countWords = (p: Pick<HappenedProject, "written" | "changed" | "done">): string[] =>
  [p.written && `${p.written} written`, p.changed && `${p.changed} changed`, p.done && `${p.done} done`].filter((words): words is string => Boolean(words));

export const inboxWords = (count: number): string => `${plural(count, "note waits", "notes wait")} in the Inbox`;

/** A task page finished in these days, for a vault that keeps no history to read it from. */
const finished = (note: NoteMeta): HappenedTodo => ({
  text: titleOf(note),
  path: note.path,
  title: titleOf(note),
  project: note.project,
  day: isoDay(new Date(note.modified)),
  at: note.modified,
  agent: null,
  commit: null,
  task: true,
});

const some = (...facts: (string | null | false | undefined)[]): string[] => facts.filter((f): f is string => Boolean(f));
const filled = (groups: ReviewGroup[]): ReviewGroup[] => groups.filter((g) => g.rows.length > 0);

/** How the project moved ("Status: Active to Paused") in a review of that project alone. */
export const ownMoves = (happened: Happened | null): readonly string[] => (happened?.project ? (happened.projects.find((p) => p.folder === happened.project)?.moves ?? []) : []);

/** What happened, group by group. Without `happened` only the task pages finished are known. A review of one project does not list it: its row would lead to where you are. */
export function happenedGroups(happened: Happened | null, review: Review, period: ReviewPeriod): ReviewGroup[] {
  const { today } = period;
  // In a daily review every day is today: it says nothing.
  const when = (day: string) => (period.from === period.to ? null : dayWords(day, today));
  const page = (group: GroupId) => (p: HappenedPage): ReviewRow => ({
    id: `${group}:${p.path}`,
    title: titleOf(p),
    icon: p.icon || !FILE_ICONS[p.kind] ? iconOf(p) : lineIcon(FILE_ICONS[p.kind]!),
    facts: some(p.what === "moved" ? "moved" : p.what === "properties" && "properties", handWords(p), group !== "journal" && when(p.day)),
    opens: p.path,
    commit: p.commit,
    source: { is: "page", page: p },
  });

  // The same words can be ticked twice at the same moment: each keeps an id of its own.
  const seen = new Map<string, number>();
  const todo = (t: HappenedTodo): ReviewRow => {
    const same = `done:${t.path}:${t.at}:${t.text}`;
    const n = seen.get(same) ?? 0;
    seen.set(same, n + 1);
    return {
      id: n ? `${same}:${n}` : same,
      title: todoName(t.text),
      icon: lineIcon(t.task ? "tasks" : "todo"),
      facts: some(!t.task && t.title, t.agent && `by ${t.agent}`, when(t.day)),
      opens: t.path,
      commit: t.commit,
      source: { is: "todo", todo: t },
    };
  };
  const done = happened && (happened.history || happened.done.length > 0) ? happened.done : review.completed.map(finished);

  if (!happened) return filled([{ id: "done", name: "Done", rows: done.map(todo) }]);
  const titles = new Map([...happened.written, ...happened.changed, ...happened.journal].map((p) => [p.path, titleOf(p)]));
  const named = (path: string): NamedPage => ({ path, title: titles.get(path) ?? path.slice(path.lastIndexOf("/") + 1).replace(/\.\w+$/, "") });
  return filled([
    { id: "written", name: "Written", rows: happened.written.map(page("written")) },
    { id: "changed", name: "Changed", rows: happened.changed.map(page("changed")) },
    { id: "journal", name: "Journal", rows: happened.journal.map(page("journal")) },
    { id: "done", name: "Done", rows: done.map(todo) },
    {
      id: "projects",
      name: "Projects",
      rows: (happened.project ? [] : happened.projects).map((p) => ({
        id: `projects:${p.folder}`,
        title: p.title || p.folder,
        icon: iconOf({ icon: p.icon, kind: "project" }),
        facts: countWords(p),
        ...(p.moves.length > 0 ? { detail: p.moves.join(" · ") } : {}),
        opens: p.path,
        commit: null,
        source: { is: "project", project: p },
      })),
    },
    {
      id: "agents",
      name: "Agents",
      rows: happened.agents.map((agent) => ({
        id: `agents:${agent.client}`,
        title: agent.client,
        icon: lineIcon("agent"),
        facts: some(agent.paths.length > 0 && plural(agent.paths.length, "page"), agent.done > 0 && `${agent.done} done`),
        opens: { view: "history" },
        commit: null,
        source: { is: "agent", agent, pages: agent.paths.map(named) },
      })),
    },
  ]);
}

const dueRow = (group: GroupId, today: string) => (item: DueItem): ReviewRow => ({
  id: `${group}:${item.key}`,
  title: item.text,
  icon: lineIcon(item.kind === "task" ? "tasks" : "todo"),
  facts: some(item.where, dayWords(item.due, today)),
  opens: item.path,
  commit: null,
  source: { is: "due", item },
});

/** What was left open: to-dos past their day, the Inbox, pages begun and left, projects due for a review. */
export function openGroups(happened: Happened | null, review: Review, today: string): ReviewGroup[] {
  return filled([
    { id: "overdue", name: "Past their day", rows: review.overdue.map(dueRow("overdue", today)) },
    {
      id: "inbox",
      name: "Inbox",
      rows: review.captures === 0 ? [] : [{ id: "inbox:count", title: inboxWords(review.captures), icon: lineIcon("inbox"), facts: [], opens: { view: "inbox", path: "triage" }, commit: null, source: { is: "inbox", count: review.captures } }],
    },
    {
      id: "begun",
      name: "Begun and left",
      rows: (happened?.begun ?? []).map((p) => ({ id: `begun:${p.path}`, title: titleOf(p), icon: iconOf(p), facts: [plural(p.words, "word"), dayWords(p.day, today)], opens: p.path, commit: null, source: { is: "page", page: p } })),
    },
    {
      id: "reviews",
      name: "Projects due for review",
      rows: review.projects.map((p) => ({
        id: `reviews:${p.folder}`,
        title: p.title,
        icon: iconOf({ icon: p.icon, kind: "project" }),
        facts: [p.reviewAfter ? dayWords(p.reviewAfter, today) : "due"],
        opens: projectReviewPlace(p.folder),
        commit: null,
        source: { is: "review", project: p },
      })),
    },
  ]);
}

/** What is due next, the decisions of these days, and highlights to meet again. */
export function aheadGroups(review: Review, period: ReviewPeriod, highlights: boolean): ReviewGroup[] {
  const { today } = period;
  const note = (group: GroupId) => (n: NoteMeta): ReviewRow => ({
    id: `${group}:${n.path}`,
    title: titleOf(n),
    icon: iconOf(n),
    facts: [dayWords(isoDay(new Date(n.modified)), today)],
    opens: n.path,
    commit: null,
    source: { is: "note", note: n },
  });
  return filled([
    { id: "due", name: period.kind === "daily" ? "Due today" : "Due in the next 7 days", rows: review.due.map(dueRow("due", today)) },
    { id: "decisions", name: "Decisions", rows: review.decisions.map(note("decisions")) },
    { id: "highlights", name: "Highlights to revisit", rows: highlights ? review.highlights.map(note("highlights")) : [] },
  ]);
}

/** The groups with only the rows that were kept. */
export function keptOf(groups: readonly ReviewGroup[], out: readonly string[]): ReviewGroup[] {
  const left = new Set(out);
  return filled(groups.map((g) => ({ ...g, rows: g.rows.filter((r) => !left.has(r.id)) })));
}
