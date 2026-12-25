// The hub's filters as the shared button and chips show them
// (ui/FilterChips.tsx): the status, what needs attention, and the archive.
// Each choice says how many projects it stands for.

import type { FilterDef } from "../../../ui/FilterChips";
import { STATUS_FILTERS, type Focus, type HubStats, type StatusFilter } from "./hub-model";

export interface HubFilters {
  status: StatusFilter;
  focus: Focus | null;
  archived: boolean;
}

const FOCUS_NAMES: Record<Focus, string> = { overdue: "Overdue to-dos", review: "Review due", stale: "Stale" };

interface Counts {
  /** Among the archived projects or the others, whichever are shown. */
  status: Record<StatusFilter, number>;
  /** Of the projects not archived. */
  stats: HubStats;
  archived: number;
}

export function hubFilters(on: HubFilters, change: (patch: Partial<HubFilters>) => void, { status, stats, archived }: Counts): FilterDef[] {
  const attention: Record<Focus, number> = { overdue: stats.projectsOverdue, review: stats.reviews, stale: stats.stale };
  return [
    {
      id: "status",
      label: "Status",
      icon: "circle-dot",
      value: on.status === "all" ? null : STATUS_FILTERS.find((f) => f.id === on.status)!.label,
      options: STATUS_FILTERS.filter((f) => f.id !== "all").map((f) => ({ value: f.id, label: f.label, detail: String(status[f.id]) })),
      onPick: (next) => change({ status: next as StatusFilter }),
      onClear: () => change({ status: "all" }),
    },
    {
      id: "focus",
      label: "Needs attention",
      icon: "alert",
      value: on.focus && FOCUS_NAMES[on.focus],
      // The figures leave the archive out, so among archived projects they would be wrong.
      options: (Object.keys(FOCUS_NAMES) as Focus[]).map((id) => ({ value: id, label: FOCUS_NAMES[id], detail: on.archived ? undefined : String(attention[id]) })),
      onPick: (next) => change({ focus: next as Focus }),
      onClear: () => change({ focus: null }),
    },
    {
      id: "archived",
      label: "Archived",
      icon: "archive",
      value: on.archived ? "Archived" : null,
      options: [{ value: "on", label: "Archived", detail: String(archived) }],
      onPick: () => change({ archived: true }),
      onClear: () => change({ archived: false }),
    },
  ];
}
