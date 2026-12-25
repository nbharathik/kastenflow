// The filters of Home's recent list, as its one Filter button and the chips of
// those that are on take them (ui/FilterChips.tsx).

import type { FilterDef } from "../../ui/FilterChips";
import { lineIcon } from "../../ui/glyph";
import type { IconName } from "../../ui/Icon";
import { FILTERS, NO_PROJECT, type FilterId, type ItemType } from "./recent-items";

const ICONS: Record<ItemType, IconName> = { page: "page", card: "card", board: "board", deck: "present", diagram: "diagram", capture: "bookmark" };

interface RecentFilters {
  type: FilterId;
  onType(next: FilterId): void;
  /** How many of each kind there are: a kind with none is not offered. */
  counts: Record<ItemType, number> | null;
  project: string | null;
  projects: readonly { folder: string; title: string }[];
  /** The name of the project that is on, also of one that is archived. */
  projectName: string | null;
  onProject(next: string | null): void;
  /** Goes to the field that filters by title. */
  onField(): void;
}

export function recentFilters({ type, onType, counts, project, projects, projectName, onProject, onField }: RecentFilters): FilterDef[] {
  const kinds = FILTERS.filter((f) => f.id !== "all" && (f.id === type || (counts?.[f.id as ItemType] ?? 0) > 0));
  const out: FilterDef[] = [
    {
      id: "title",
      label: "Title",
      icon: "search",
      // Never "on": the field itself shows what is typed.
      value: null,
      options: [{ value: "title", label: "By title…", detail: "/" }],
      onPick: onField,
      onClear: onField,
    },
    {
      id: "kind",
      label: "Kind",
      icon: "layers",
      value: type === "all" ? null : FILTERS.find((f) => f.id === type)!.label,
      chosen: type === "all" ? null : type,
      options: kinds.map((f) => ({ value: f.id, label: f.label, icon: lineIcon(ICONS[f.id as ItemType]), detail: String(counts?.[f.id as ItemType] ?? 0) })),
      onPick: (value) => onType(value as FilterId),
      onClear: () => onType("all"),
    },
  ];
  if (projects.length > 0 || project !== null) {
    out.push({
      id: "project",
      label: "Project",
      icon: "project",
      value: project === null ? null : project === NO_PROJECT ? "None" : projectName,
      chosen: project,
      options: [...projects.map((p) => ({ value: p.folder, label: p.title })), { value: NO_PROJECT, label: "No project" }],
      onPick: (value) => onProject(value),
      onClear: () => onProject(null),
    });
  }
  return out;
}
