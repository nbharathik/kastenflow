// The hub's filters as the shared button and chips show them
// (ui/FilterChips.tsx): the status and the archive. What needs a
// look stands beside them (StatStrip.tsx). Each choice says how many projects it stands for.

import type { FilterDef } from "../../../ui/FilterChips";
import { STATUS_FILTERS, type StatusFilter } from "./hub-model";

export interface HubFilters {
  status: StatusFilter;
  archived: boolean;
}

interface Counts {
  /** Among the archived projects or the others, whichever are shown. */
  status: Record<StatusFilter, number>;
  archived: number;
}

export function hubFilters(on: HubFilters, change: (patch: Partial<HubFilters>) => void, { status, archived }: Counts): FilterDef[] {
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
