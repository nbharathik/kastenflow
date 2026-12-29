// Which projects are shown, in what order and in which groups. Pure.

import type { Arrangement } from "../../../workspace/project-order";
import { groupProjects } from "../hub-groups";
import { filterProjects, hubStats, overdueOf, sortProjects, type Focus, type SortId, type StatusFilter } from "../hub-model";
import type { ProjectItem } from "./item";
import type { GroupBy, WayGroup } from "./way-props";

export interface Asked {
  status: StatusFilter;
  archived: boolean;
  focus: Focus | null;
  text: string;
}

const at = (item: ProjectItem) => item.due ?? "9999";

/** The projects asked for, in order. */
export function arrange(items: readonly ProjectItem[], asked: Asked, sort: SortId, prefs: Arrangement, now: number): ProjectItem[] {
  const byFolder = new Map(items.map((i) => [i.folder, i]));
  const { focus } = asked;
  // A project is also found by its next step and its tags.
  const words = asked.text.toLowerCase().split(/\s+/).filter(Boolean);
  const kept = filterProjects(
    items.map((i) => i.s),
    { ...asked, text: "", focus: focus === "need" ? null : focus },
    now,
  ).filter((s) => {
    const item = byFolder.get(s.folder)!;
    if (focus === "need" && !item.need) return false;
    const hay = `${s.title}\n${s.summary ?? ""}\n${item.next?.title ?? ""}\n${item.tags.join(" ")}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
  const sorted = sortProjects(kept, sort === "deadline" ? "name" : sort, prefs).map((s) => byFolder.get(s.folder)!);
  return sort === "deadline" ? sorted.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)) : sorted;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** The same in groups. A project of several tags stands under its first one: nothing is listed twice. `away` are the archived ones, listed after the others. */
export function grouped(shown: readonly ProjectItem[], away: readonly ProjectItem[], by: GroupBy, onlyAway: boolean): WayGroup[] {
  const put: WayGroup[] = away.length > 0 ? [{ id: "group:archived", name: "Archived", items: away }] : [];
  if (by === "status" || onlyAway) {
    const byFolder = new Map([...shown, ...away].map((i) => [i.folder, i]));
    return groupProjects(
      shown.map((i) => i.s),
      away.map((i) => i.s),
      onlyAway,
    ).map((g) => ({ id: g.id, name: g.name, items: g.items.map((s) => byFolder.get(s.folder)!) }));
  }
  if (by === "none") return [...(shown.length > 0 ? [{ id: "all", name: "Projects", items: shown }] : []), ...put];
  const tags = new Map<string, { name: string; items: ProjectItem[] }>();
  const none: ProjectItem[] = [];
  for (const item of shown) {
    const tag = item.tags[0];
    if (tag === undefined) none.push(item);
    else {
      const key = tag.toLowerCase();
      const group = tags.get(key) ?? { name: `#${tag}`, items: [] };
      group.items.push(item);
      tags.set(key, group);
    }
  }
  const named = [...tags].sort(([a], [b]) => collator.compare(a, b)).map(([key, g]) => ({ id: `tag:${key}`, ...g }));
  return [...named, ...(none.length > 0 ? [{ id: "tag:", name: "No tag", items: none }] : []), ...put];
}

/** How many projects each look would show, by the same rules as the look itself. */
export function focusCounts(items: readonly ProjectItem[], now: number): Record<Focus, number> {
  const all = items.filter((i) => !i.s.archived);
  const { reviews, stale } = hubStats(
    all.map((i) => i.s),
    now,
  );
  return { need: all.filter((i) => i.need).length, overdue: all.filter((i) => overdueOf(i.s) > 0).length, review: reviews, stale };
}

