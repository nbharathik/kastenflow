// The Highlights view's one row of controls: a field to find words, one menu
// with every filter, a chip for each that is on (a press takes it off), and
// how the highlights are laid out.

import { useMemo } from "react";

import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { SearchField } from "../../../ui/SearchField";
import { Segmented } from "../../../ui/Segmented";
import { useListField, type ListKeys } from "../../../ui/useListKeys";
import { COLOR_NAMES, HIGHLIGHT_COLORS } from "../colors";
import { isFiltering, NO_FILTERS, type MarkFilters, type MarkPlace } from "./marks";

import "../colors.css";
import "./filters.css";

export type Layout = "sources" | "newest";

interface Props {
  filters: MarkFilters;
  onFilters(patch: Partial<MarkFilters>): void;
  /** Everything there is, for what the menu offers. */
  places: readonly MarkPlace[];
  /** A project's name, by its folder. */
  projectTitle(folder: string): string;
  layout: Layout;
  onLayout(layout: Layout): void;
  keys: ListKeys;
}

const Swatch = ({ color }: { color: string }) => <span className={`kasten-hls-dot is-${color}`} aria-hidden="true" />;

const byName = (a: string, b: string) => a.localeCompare(b);

/** Choices of which one, or none, is on. */
const pick = <T extends string>(label: string, now: T | null, choices: { value: T; label: string }[], set: (value: T | null) => void): MenuEntry => ({
  label,
  submenu: choices.map((c) => ({ id: c.value, label: c.label, title: c.label, checked: now === c.value, onSelect: () => set(now === c.value ? null : c.value) })),
});

export function FilterBar({ filters: f, onFilters, places, projectTitle, layout, onLayout, keys }: Props) {
  const field = useListField(keys, "grid");
  const offered = useMemo(() => {
    const marked = places.filter((p) => p.marks.length > 0);
    const marks = marked.flatMap((p) => p.marks);
    const perColor = new Map<string, number>();
    for (const m of marks) perColor.set(m.color, (perColor.get(m.color) ?? 0) + 1);
    return {
      marked,
      perColor,
      kinds: new Set(marked.map((p) => p.kind)).size,
      projects: [...new Set(marked.flatMap((p) => p.projects))],
      tags: [...new Set(marks.flatMap((m) => m.tags))].sort(byName),
    };
  }, [places]);

  const colour = (color: (typeof HIGHLIGHT_COLORS)[number]) => onFilters({ colors: f.colors.includes(color) ? f.colors.filter((c) => c !== color) : [...f.colors, color] });
  const items: MenuEntry[] = [
    { label: "Colour", submenu: HIGHLIGHT_COLORS.map((c) => ({ label: COLOR_NAMES[c], icon: <Swatch color={c} />, checked: f.colors.includes(c), hint: String(offered.perColor.get(c) ?? 0), onSelect: () => colour(c) })) },
    ...(offered.kinds > 1 ? [pick("Kind", f.kind, [{ value: "pdf", label: "PDFs" }, { value: "page", label: "Saved pages" }], (kind) => onFilters({ kind }))] : []),
    ...(offered.marked.length > 1 ? [pick("PDF or page", f.place, offered.marked.map((p) => ({ value: p.path, label: p.title })), (place) => onFilters({ place }))] : []),
    ...(offered.projects.length > 0 ? [pick("Project", f.project, offered.projects.map((p) => ({ value: p, label: projectTitle(p) })).sort((a, b) => byName(a.label, b.label)), (project) => onFilters({ project }))] : []),
    ...(offered.tags.length > 0 ? [pick("Tag", f.tag, offered.tags.map((t) => ({ value: t, label: `#${t}` })), (tag) => onFilters({ tag }))] : []),
    "divider",
    { label: "No card yet", checked: f.uncarded, onSelect: () => onFilters({ uncarded: !f.uncarded }) },
  ];

  const title = (path: string) => places.find((p) => p.path === path)?.title ?? path;
  const chips: { key: string; label: string; color?: string; off(): void }[] = [
    ...HIGHLIGHT_COLORS.filter((c) => f.colors.includes(c)).map((c) => ({ key: c, label: COLOR_NAMES[c], color: c, off: () => colour(c) })),
    ...(f.kind ? [{ key: "kind", label: f.kind === "pdf" ? "PDFs" : "Saved pages", off: () => onFilters({ kind: null }) }] : []),
    ...(f.place ? [{ key: "place", label: title(f.place), off: () => onFilters({ place: null }) }] : []),
    ...(f.project ? [{ key: "project", label: projectTitle(f.project), off: () => onFilters({ project: null }) }] : []),
    ...(f.tag ? [{ key: "tag", label: `#${f.tag}`, off: () => onFilters({ tag: null }) }] : []),
    ...(f.uncarded ? [{ key: "uncarded", label: "No card yet", off: () => onFilters({ uncarded: false }) }] : []),
  ];

  return (
    <div className="kasten-hls-bar" role="toolbar" aria-label="Filters">
      <SearchField className="kasten-hls-find" value={f.words} onChange={(words) => onFilters({ words })} placeholder="Find in highlights" input={field} />
      <Menu label="Filter" items={items} align="left" buttonClass="ui-btn is-quiet">
        <Icon name="filter" className="size-4" />
        Filter
      </Menu>
      {chips.length > 0 && (
        <ul className="kasten-hls-chips" aria-label="Filters on">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button type="button" className="ui-chip is-selected" aria-label={`Remove filter: ${chip.label}`} title={`Remove filter: ${chip.label}`} onClick={chip.off}>
                {chip.color && <Swatch color={chip.color} />}
                <span className="truncate">{chip.label}</span>
                <Icon name="close" className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {isFiltering(f) && (
        <button type="button" className="ui-btn is-quiet is-sm" onClick={() => onFilters(NO_FILTERS)}>
          Clear
        </button>
      )}
      <span className="flex-1" />
      <Segmented label="Show" value={layout} onChange={onLayout} choices={[{ value: "sources", label: "By source" }, { value: "newest", label: "Newest" }]} />
    </div>
  );
}
