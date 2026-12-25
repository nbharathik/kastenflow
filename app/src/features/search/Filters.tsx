// The filters under the field. Each reads its part of the words typed and
// writes it back into them (query-edit.ts); its cross takes it out.

import type { ReactNode } from "react";

import { useToday } from "../../lib/use-today";
import { IconButton } from "../../ui/Button";
import { DateFilterField } from "../library/DateFilterField";
import { Dropdown, type DropdownOption } from "../library/Dropdown";
import { KINDS } from "../library/filters";
import { titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { projects, tagCounts } from "../workspace/tree";
import { BY_FILTER } from "./extras";
import { readFilters, toggleTag, withChanged, withFilter, without, type By } from "./query-edit";

const BY: DropdownOption[] = [
  { value: "", label: "By anyone" },
  { value: "me", label: "By me" },
  { value: "agent", label: "By agents" },
];

/** The choice, and when it was typed and is none of them, that too. */
const withTyped = (options: DropdownOption[], value: string, group?: string): DropdownOption[] => (options.some((o) => o.value === value) ? options : [...options, { value, label: value, ...(group ? { group } : {}) }]);

export function Filters({ query, onQuery, children }: { query: string; onQuery(query: string): void; children?: ReactNode }) {
  const notes = useWorkspace((s) => s.notes);
  const weekStart = usePrefs((s) => s.weekStart);
  const { kind, project, tags, changed, by } = readFilters(query, useToday(), weekStart);
  const places = projects(notes)
    .filter((p) => p.project)
    .map((p) => ({ value: p.project!.toLowerCase(), label: titleOf(p) }));
  const has = (tag: string) => tags.includes(tag.toLowerCase());
  const set = (key: "type" | "project" | "by") => (value: string) => onQuery(withFilter(query, key, value || null));

  return (
    <div role="toolbar" aria-label="Filters" className="kasten-search-filters">
      <Filter name="kind" onClear={kind && (() => set("type")(""))}>
        <Dropdown label="Kind" value={kind ?? ""} active={kind !== null} onChange={set("type")} options={withTyped(KINDS.map((k) => (k.id === "all" ? { value: "", label: "Any kind" } : { value: k.id, label: k.label })), kind ?? "")} />
      </Filter>
      <Filter name="project" onClear={project && (() => set("project")(""))}>
        <Dropdown label="Project" value={project ?? ""} active={project !== null} onChange={set("project")} options={withTyped([{ value: "", label: "Any project" }, ...places], project ?? "")} />
      </Filter>
      <Filter name="tag" onClear={tags.length > 0 && (() => onQuery(without(query, ["tag"])))}>
        <Dropdown
          label="Tag"
          value={tags.length === 1 ? tags[0]! : ""}
          display={tags.length === 0 ? "Any tag" : tags.map((t) => `#${t}`).join(" ")}
          active={tags.length > 0}
          onChange={(tag) => onQuery(tag ? toggleTag(query, tag) : without(query, ["tag"]))}
          options={[
            { value: "", label: "Any tag" },
            // Choosing one of these again takes it out.
            ...tags.map((t) => ({ value: t, label: `#${t}`, group: "Chosen" })),
            ...tagCounts(notes)
              .filter((t) => !has(t.tag))
              .map((t) => ({ value: t.tag, label: `#${t.tag}`, detail: String(t.count), group: "Tags" })),
          ]}
        />
      </Filter>
      <Filter name="days" onClear={changed !== "any" && (() => onQuery(withChanged(query, "any")))}>
        <DateFilterField label="Changed" value={changed} onChange={(filter) => onQuery(withChanged(query, filter))} />
      </Filter>
      {BY_FILTER && (
        <Filter name="writer" onClear={by && (() => set("by")(""))}>
          <Dropdown label="By" value={by ?? ""} active={by !== null} onChange={(value) => set("by")(value as By | "")} options={BY} />
        </Filter>
      )}
      {children}
    </div>
  );
}

function Filter({ name, onClear, children }: { name: string; onClear: (() => void) | null | false | ""; children: ReactNode }) {
  return (
    <span className="kasten-search-filter">
      {children}
      {onClear && <IconButton size="sm" icon="close" label={`Take out the ${name} filter`} onClick={onClear} />}
    </span>
  );
}
