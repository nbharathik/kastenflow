// The columns of the board: Active, Paused, Done, and one for each status of a
// person's own that some project has. Pure.

import { dayOf, nearDay } from "../../../../../lib/dates";
import type { ProjectStatus } from "../../../../../lib/vault/project-types";
import { PROJECT_STATUSES } from "../../../../../lib/vault/project-types";
import { statusOfProps } from "../../../state/status";
import type { ProjectItem } from "../item";

export interface StatusColumn {
  /** The status in words; what a card is asked to become. */
  id: string;
  /** The status a card dropped here gets; null for one the app does not write. */
  status: ProjectStatus | null;
  items: ProjectItem[];
}

/** The status a project has now, in the page's own words where the app does not know it. One paused until a day is active again from that day on. */
export function statusWord(item: ProjectItem, today: string): string {
  if (!item.note) return item.s.status;
  const status = statusOfProps(item.note.props);
  const until = status === "Paused" ? dayOf(item.note.props.paused_until) : null;
  if (until !== null && until <= today) return "Active";
  if (status !== "Other") return status;
  return typeof item.note.props.status === "string" ? item.note.props.status.trim() : "Other";
}

/** `moving` are cards on their way: the column each was dropped on, until its page says so. */
export function columnsOf(items: readonly ProjectItem[], moving: ReadonlyMap<string, string>, today: string): StatusColumn[] {
  const columns: StatusColumn[] = PROJECT_STATUSES.map((status) => ({ id: status, status, items: [] }));
  for (const item of items) {
    if (item.s.archived) continue;
    const word = moving.get(item.folder) ?? statusWord(item, today);
    let column = columns.find((c) => c.id.toLowerCase() === word.toLowerCase());
    if (!column) columns.push((column = { id: word, status: null, items: [] }));
    column.items.push(item);
  }
  return columns;
}

/** The next column beside `from` that takes a card; null when there is none. */
export function columnBeside(columns: readonly StatusColumn[], from: string, step: -1 | 1): StatusColumn | null {
  const at = columns.findIndex((c) => c.id === from);
  for (let i = at + step; at >= 0 && i >= 0 && i < columns.length; i += step) if (columns[i]!.status) return columns[i]!;
  return null;
}

/** What a paused project waits for: "until Mar 12, under review"; null for one paused with no word of it. */
export function pauseWords(item: ProjectItem, today: string): string | null {
  const props = item.note?.props ?? {};
  if (statusWord(item, today) !== "Paused") return null;
  const until = dayOf(props.paused_until);
  const why = typeof props.paused_for === "string" ? props.paused_for.trim() : "";
  const day = until === null ? "" : `until ${nearDay(until, today).replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase())}`;
  return [day, why].filter(Boolean).join(", ") || null;
}
