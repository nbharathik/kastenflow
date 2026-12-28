// History's one Filter button: an agent, a project, a day. What is chosen
// stands beside it as chips, each with a way to take it off.

import { Menu, type MenuEntry } from "../../shell/Menu";
import { FilterTag } from "../../ui/FilterChips";
import { Icon } from "../../ui/Icon";
import type { CommitInfo } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { projects as projectsOf } from "../workspace/tree";
import { filterChoices, type Narrow } from "./change-filter";
import { shortDay } from "./group";

interface FilterProps {
  commits: readonly CommitInfo[];
  value: Narrow;
  onChange(value: Narrow): void;
}

/** A project's folder in the vault, from its page's path. */
const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

function useProjects(): { folder: string; title: string }[] {
  const notes = useWorkspace((s) => s.notes);
  return projectsOf(notes).map((p) => ({ folder: folderOf(p.path), title: titleOf(p) }));
}

export function ChangeFilter({ commits, value, onChange }: FilterProps) {
  const projects = useProjects();
  const { agents, days } = filterChoices(commits);
  const choices = <K extends keyof Narrow>(key: K, any: string, list: { value: string; label: string }[]): MenuEntry[] => [
    { label: any, checked: value[key] === null, onSelect: () => onChange({ ...value, [key]: null }) },
    ...list.map((c) => ({ id: c.value, label: c.label, checked: value[key] === c.value, onSelect: () => onChange({ ...value, [key]: c.value }) })),
  ];
  const items: MenuEntry[] = [
    ...(agents.length > 0 ? [{ label: "Agent", icon: <Icon name="agent" />, submenu: choices("agent", "Any agent or you", agents.map((a) => ({ value: a, label: a }))) }] : []),
    ...(projects.length > 0 ? [{ label: "Project", icon: <Icon name="folder" />, submenu: choices("project", "Any project", projects.map((p) => ({ value: p.folder, label: p.title }))) }] : []),
    { label: "Day", icon: <Icon name="calendar" />, submenu: choices("day", "Any day", days.map((d) => ({ value: d.day, label: d.label }))) },
  ];
  return (
    <Menu label="Filter the changes" align="left" items={items} buttonClass="ui-icon-btn">
      <Icon name="filter" />
    </Menu>
  );
}

/** What the list is narrowed to, a chip each. */
export function FilterChips({ value, onChange }: Omit<FilterProps, "commits">) {
  const projects = useProjects();
  if (value.agent === null && value.project === null && value.day === null) return null;
  return (
    <div className="ui-filters" role="group" aria-label="Filters">
      {value.agent !== null && <FilterTag label={value.agent} onRemove={() => onChange({ ...value, agent: null })} />}
      {value.project !== null && <FilterTag label={projects.find((p) => p.folder === value.project)?.title ?? value.project} onRemove={() => onChange({ ...value, project: null })} />}
      {value.day !== null && <FilterTag label={shortDay(value.day)} onRemove={() => onChange({ ...value, day: null })} />}
    </div>
  );
}
