// What Home's "Needs you" lists: what waits for an answer from the person,
// the most pressing first, one line and one button each. Pure.

import { dayOf } from "../../../lib/dates";
import { isDoneIn } from "../../../lib/done";
import type { NoteMeta } from "../../../lib/vault/types";
import type { IconName } from "../../../ui/Icon";
import type { SyncState } from "../../backup/sync-state";
import { queueOf, REVIEW_AFTER } from "../../inbox/queue";
import { titleOf } from "../../workspace/names";
import { noteAt } from "../../workspace/tree";

export type NeedKind = "unsaved" | "sync" | "agents" | "review" | "inbox";

/** All of it plain values: it is kept and drawn at once the next time (lib/kept-list.ts). */
export interface Need {
  /** Its kind, and for an unsaved page or one project its path. */
  id: string;
  kind: NeedKind;
  icon: IconName;
  text: string;
  /** The button's words. */
  act: string;
  path?: string;
}

export interface NeedFacts {
  notes: readonly NoteMeta[];
  /** The projects that are not archived. */
  projects: readonly NoteMeta[];
  /** The pages whose last save did not work. */
  unsaved: readonly string[];
  sync: SyncState | null;
  /** What agents changed today, and how much of it waits for a yes. */
  agents: { changes: number; waiting: number } | null;
  today: string;
}

const reviewDue = (project: NoteMeta, today: string): boolean => {
  const day = dayOf(project.props[REVIEW_AFTER]);
  return day !== null && day <= today && !isDoneIn(project.props);
};

export function needsOf({ notes, projects, unsaved, sync, agents, today }: NeedFacts): Need[] {
  const out: Need[] = unsaved.map((path) => {
    const note = noteAt(notes, path);
    return { id: `unsaved:${path}`, kind: "unsaved", icon: "alert", text: `“${note ? titleOf(note) : path.slice(path.lastIndexOf("/") + 1)}” is not saved yet`, act: "Open", path };
  });
  if (sync?.state === "attention" && sync.action) out.push({ id: "sync", kind: "sync", icon: "refresh", text: sync.detail, act: sync.action.label });
  if (agents && agents.waiting > 0) out.push({ id: "agents", kind: "agents", icon: "agent", text: agents.waiting === 1 ? "1 change by an agent waits for you" : `${agents.waiting} changes by agents wait for you`, act: "Review" });
  const due = projects.filter((project) => reviewDue(project, today));
  if (due.length === 1) out.push({ id: `review:${due[0]!.path}`, kind: "review", icon: "calendar-check", text: `“${titleOf(due[0]!)}” is due for a review`, act: "Open", path: due[0]!.path });
  else if (due.length > 1) out.push({ id: "review", kind: "review", icon: "calendar-check", text: `${due.length} projects are due for a review`, act: "Look" });
  const cards = queueOf(notes, today).length;
  if (cards > 0) out.push({ id: "inbox", kind: "inbox", icon: "inbox", text: cards === 1 ? "1 note waits in the Inbox" : `${cards.toLocaleString()} notes wait in the Inbox`, act: "Sort" });
  return out;
}

const KINDS: readonly NeedKind[] = ["unsaved", "sync", "agents", "review", "inbox"];

/** A line as it was kept, or null when it is not one. What is unsaved is only true of this moment, so it is never taken from before. */
export function readNeed(value: unknown): Need | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, kind, icon, text, act, path } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof icon !== "string" || typeof text !== "string" || typeof act !== "string") return null;
  if (!KINDS.includes(kind as NeedKind) || kind === "unsaved") return null;
  return { id, kind: kind as NeedKind, icon: icon as IconName, text, act, ...(typeof path === "string" ? { path } : {}) };
}
