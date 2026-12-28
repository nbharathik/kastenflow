// The Library's filters as the shared button and chips show them
// (ui/FilterChips.tsx): type, project, tag, the two dates, and two switches.

import { lineIcon } from "../../ui/glyph";
import type { FilterDef } from "../../ui/FilterChips";
import type { IconName } from "../../ui/icons";
import { DATE_PRESETS, dateFilterLabel, type DateFilter } from "./date-filter";
import { CustomDates } from "./DateFilterField";
import { INBOX, KINDS, PAGES, type Filters, type TagCount } from "./filters";

interface Known {
  /** Projects by folder, with their titles and icons. */
  projects: readonly { folder: string; title: string; icon: string }[];
  tags: readonly TagCount[];
  /** Whether link and board counts have loaded (the switches need them). */
  counted: boolean;
}

/** One of the two dates. */
export function dateDef(id: "updated" | "created", label: "Updated" | "Created", icon: IconName, value: DateFilter, onChange: (value: DateFilter) => void): FilterDef {
  return {
    id,
    label,
    icon,
    value: value === "any" ? null : dateFilterLabel(value),
    chosen: value,
    options: DATE_PRESETS.filter((p) => p.id !== "any").map((p) => ({ value: p.id, label: p.label })),
    onPick: (next) => onChange(next as DateFilter),
    onClear: () => onChange("any"),
    more: () => <CustomDates label={label} value={value} onChange={onChange} />,
  };
}

/** Every filter of the Library, on or off. */
export function libraryFilters(filters: Filters, change: (patch: Partial<Filters>) => void, { projects, tags, counted }: Known): FilterDef[] {
  const { kind, place, tag } = filters;
  const places = [
    { value: INBOX, label: "Inbox", icon: lineIcon("inbox") },
    { value: PAGES, label: "Pages (no project)", icon: lineIcon("page") },
    ...projects.map((p) => ({ value: p.folder, label: p.title, icon: p.icon, group: "Projects" })),
  ];
  const waiting = counted ? undefined : "counting…";
  const type: FilterDef = {
    id: "kind",
    label: "Type",
    icon: "layers",
    value: kind === "all" ? null : (KINDS.find((k) => k.id === kind)?.label ?? kind),
    chosen: kind,
    options: KINDS.filter((k) => k.id !== "all").map((k) => ({ value: k.id, label: k.label })),
    onPick: (next) => change({ kind: next as Filters["kind"] }),
    onClear: () => change({ kind: "all" }),
  };
  // An animation is a file: a project, tags, dates and links are what notes have.
  if (kind === "animation") return [type];
  return [
    type,
    {
      id: "place",
      label: "Project",
      icon: "project",
      // A project that is gone is still what the filter asks for.
      value: place === null ? null : (places.find((p) => p.value === place)?.label ?? place),
      chosen: place,
      options: places,
      onPick: (next) => change({ place: next }),
      onClear: () => change({ place: null }),
    },
    {
      id: "tag",
      label: "Tag",
      icon: "tag",
      value: tag === null ? null : `#${tags.find((t) => t.tag === tag)?.label ?? tag}`,
      chosen: tag,
      options: tags.map((t) => ({ value: t.tag, label: `#${t.label}`, detail: String(t.count) })),
      onPick: (next) => change({ tag: next }),
      onClear: () => change({ tag: null }),
      list: true,
    },
    dateDef("updated", "Updated", "history", filters.updated, (updated) => change({ updated })),
    dateDef("created", "Created", "calendar", filters.created, (created) => change({ created })),
    {
      id: "no-board",
      label: "On no whiteboard",
      icon: "board",
      value: filters.noBoard ? "On no whiteboard" : null,
      options: [{ value: "on", label: "On no whiteboard", detail: waiting }],
      onPick: () => change({ noBoard: true }),
      onClear: () => change({ noBoard: false }),
    },
    {
      id: "orphans",
      label: "Not linked",
      icon: "link",
      value: filters.orphans ? "Not linked" : null,
      options: [{ value: "on", label: "Not linked", detail: waiting ?? "no links, no board" }],
      onPick: () => change({ orphans: true }),
      onClear: () => change({ orphans: false }),
    },
  ];
}
