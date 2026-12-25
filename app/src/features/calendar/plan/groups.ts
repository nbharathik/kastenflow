// What has no day yet, by project: the projects in their order, then the
// journal, then every other page. Pure.

import type { NoteMeta } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { isOver, type TaskEntry } from "../../tasks/entries";
import { iconOf, titleOf } from "../../workspace/names";

export interface PlanGroup {
  key: string;
  label: string;
  icon: string;
  items: TaskEntry[];
}

/** The open entries without a day whose name, page or project has `text` in it. What waits for "someday" is not for this week. */
export function undated(entries: readonly TaskEntry[], projects: readonly NoteMeta[], text = ""): PlanGroup[] {
  const words = text.trim().toLowerCase();
  const known = new Map(projects.map((note) => [`project:${note.project}`, note]));
  const groups = new Map<string, PlanGroup>();
  for (const entry of entries) {
    if (entry.due !== null || entry.done || isOver(entry.status) || entry.status === "someday") continue;
    let group = groups.get(entry.where);
    if (!group) {
      const project = known.get(entry.where);
      const label = project ? titleOf(project) : entry.where === "journal" ? "Journal" : entry.where === "other" ? "Other pages" : entry.where.slice("project:".length);
      group = { key: entry.where, label, icon: project ? iconOf(project) : lineIcon(entry.where === "journal" ? "journal" : "page"), items: [] };
      groups.set(entry.where, group);
    }
    if (!words || [entry.name, entry.page, group.label].some((name) => name.toLowerCase().includes(words))) group.items.push(entry);
  }
  const order = [...known.keys()];
  const rank = (key: string) => (key === "other" ? order.length + 2 : key === "journal" ? order.length + 1 : order.includes(key) ? order.indexOf(key) : order.length);
  return [...groups.values()].filter((group) => group.items.length > 0).sort((a, b) => rank(a.key) - rank(b.key));
}
