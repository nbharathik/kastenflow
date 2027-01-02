// The filters of Home's recent list, as its one Filter button and the chips of
// those that are on take them (ui/FilterChips.tsx). Kinds, projects and tags
// take several at once.

import { wordsOf, type FilterDef } from "../../ui/FilterChips";
import { lineIcon } from "../../ui/glyph";
import type { IconName } from "../../ui/Icon";
import { NO_PROJECT, turned, TYPES, type ItemType, type RecentChoice } from "./recent-choice";

const ICONS: Record<ItemType, IconName> = { page: "page", card: "card", board: "board", deck: "present", diagram: "diagram", capture: "bookmark" };

interface RecentFilters {
  /** What is on. Projects and tags that are gone are not in it. */
  choice: RecentChoice;
  onChoice(patch: Partial<RecentChoice>): void;
  /** How many of each kind there are: a kind with none is not offered. */
  counts: Record<ItemType, number> | null;
  /** The projects to choose from, by folder. */
  projects: readonly { folder: string; title: string }[];
  /** A project's name, also of one that is archived. */
  projectName(folder: string): string;
  tags: readonly { tag: string; count: number }[];
  /** What is left out and still there. */
  out: readonly { path: string; title: string; icon: string }[];
  /** Goes to the field that filters by title. */
  onField(): void;
}

export function recentFilters({ choice, onChoice, counts, projects, projectName, tags, out, onField }: RecentFilters): FilterDef[] {
  const kinds = TYPES.filter((t) => choice.kinds.includes(t.id) || (counts?.[t.id] ?? 0) > 0);
  const filters: FilterDef[] = [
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
      value: wordsOf(TYPES.filter((t) => choice.kinds.includes(t.id)).map((t) => t.label)),
      picked: choice.kinds,
      options: kinds.map((t) => ({ value: t.id, label: t.label, icon: lineIcon(ICONS[t.id]), detail: String(counts?.[t.id] ?? 0) })),
      onPick: (value) => onChoice({ kinds: turned(choice.kinds, value as ItemType) }),
      onClear: () => onChoice({ kinds: [] }),
    },
  ];
  if (projects.length > 0 || choice.projects.length > 0) {
    filters.push({
      id: "project",
      label: "Project",
      icon: "project",
      value: wordsOf(choice.projects.map((folder) => (folder === NO_PROJECT ? "None" : projectName(folder)))),
      picked: choice.projects,
      options: [...projects.map((p) => ({ value: p.folder, label: p.title })), { value: NO_PROJECT, label: "No project" }],
      onPick: (value) => onChoice({ projects: turned(choice.projects, value) }),
      onClear: () => onChoice({ projects: [] }),
    });
  }
  if (tags.length > 0) {
    filters.push({
      id: "tag",
      label: "Tag",
      icon: "tag",
      value: wordsOf(choice.tags.map((tag) => `#${tag}`)),
      picked: choice.tags,
      options: tags.map((t) => ({ value: t.tag, label: `#${t.tag}`, detail: String(t.count) })),
      onPick: (value) => onChoice({ tags: turned(choice.tags, value) }),
      onClear: () => onChoice({ tags: [] }),
    });
  }
  filters.push({
    id: "mine",
    label: "Only what I opened",
    icon: "history",
    value: choice.mine ? "Only what I opened" : null,
    options: [{ value: "mine", label: "Only what I opened" }],
    onPick: () => onChoice({ mine: true }),
    onClear: () => onChoice({ mine: false }),
  });
  if (out.length > 0) {
    filters.push({
      id: "out",
      label: "Left out",
      icon: "eye-off",
      // Said in the menu only: a chip for what is not shown would be in the way.
      value: null,
      hint: String(out.length),
      picked: out.map((o) => o.path),
      options: out.map((o) => ({ value: o.path, label: o.title, icon: o.icon })),
      onPick: (path) => onChoice({ out: choice.out.filter((was) => was !== path) }),
      onClear: () => onChoice({ out: [] }),
    });
  }
  return filters;
}
