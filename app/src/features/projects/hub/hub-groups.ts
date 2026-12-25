// How the list of projects is laid out: its groups, the day a row shows, and
// where a project moved by hand lands. Pure.

import { dayOf, nearDay } from "../../../lib/dates";
import type { ProjectStatus, ProjectSummary } from "../../../lib/vault/project-types";
import { agoShort } from "./hub-text";

export type GroupId = "group:active" | "group:paused" | "group:done" | "group:other" | "group:archived" | "group:only-archived";

export interface HubGroup {
  id: GroupId;
  name: string;
  items: ProjectSummary[];
}

/** Folded until it is opened: what was put away. */
export const FOLDED: readonly string[] = ["group:archived"];

const STATUS_GROUPS = [
  { id: "group:active", name: "Active", status: "Active" },
  { id: "group:paused", name: "Paused", status: "Paused" },
  { id: "group:done", name: "Done", status: "Done" },
  // A status of the person's own making.
  { id: "group:other", name: "Another status", status: "Other" },
] as const;

/** The status a group stands for; null for the others. */
export function statusOfGroup(id: string): ProjectStatus | null {
  const status = STATUS_GROUPS.find((g) => g.id === id)?.status;
  return status === undefined || status === "Other" ? null : status;
}

/** `shown` by status, with what is archived after it. Groups with nothing in them are left out. `only`: the archived ones are all there is to show. */
export function groupProjects(shown: readonly ProjectSummary[], archived: readonly ProjectSummary[], only: boolean): HubGroup[] {
  if (only) return shown.length > 0 ? [{ id: "group:only-archived", name: "Archived", items: [...shown] }] : [];
  const known = new Set<string>(["Active", "Paused", "Done"]);
  const groups: HubGroup[] = STATUS_GROUPS.map(({ id, name, status }) => ({ id, name, items: shown.filter((s) => (status === "Other" ? !known.has(s.status) : s.status === status)) }));
  groups.push({ id: "group:archived", name: "Archived", items: [...archived] });
  return groups.filter((g) => g.items.length > 0);
}

/** The project beside `folder` that it may change places with, one step on: in its group, and pinned like it is. */
export function neighbour(groups: readonly HubGroup[], pinned: ReadonlySet<string>, folder: string, step: -1 | 1): string | null {
  const items = groups.find((g) => g.items.some((s) => s.folder === folder))?.items ?? [];
  const next = items[items.findIndex((s) => s.folder === folder) + step]?.folder;
  return next !== undefined && pinned.has(next) === pinned.has(folder) ? next : null;
}

/** The place in `order` of the item at `from` once it is dropped beside `target`. */
export function landing(order: readonly string[], from: number, target: string, after: boolean): number {
  const slot = order.indexOf(target) + (after ? 1 : 0);
  return slot > from ? slot - 1 : slot;
}

/** The day a project page says the project is due: its `due`, or else its `end`. */
export const dueOf = (props: Readonly<Record<string, unknown>> | undefined): string | null => dayOf(props?.due) ?? dayOf(props?.end);

export interface When {
  text: string;
  /** Only for what is late. */
  tone?: "danger" | "warning";
  title: string;
}

const lower = (day: string) => day.replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase());

/** The one day a row shows: when it is due, else when it is to be reviewed, else when it last changed. */
export function whenOf(s: ProjectSummary, due: string | null, today: string, now: number): When {
  const last = s.latest ? `Last change ${agoShort(s.latest.modified, now)}${s.latest.title.trim() ? `: ${s.latest.title.trim()}` : ""}` : "Nothing in it yet";
  const open = !s.archived && s.status !== "Done";
  if (open && due) return { text: `due ${lower(nearDay(due, today))}`, tone: due < today ? "danger" : undefined, title: last };
  if (open && s.reviewDue) return { text: "review due", tone: "warning", title: last };
  if (open && s.reviewAfter) return { text: `review ${lower(nearDay(s.reviewAfter, today))}`, title: last };
  return { text: s.latest ? agoShort(s.latest.modified, now) : "", title: last };
}
