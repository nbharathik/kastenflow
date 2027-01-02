// How the pages and projects at the top of the sidebar are arranged: put in
// an order, pinned or archived. The order and the pins are window preferences
// that hold a project by its folder's name and a page by its path; archiving
// is `archived: true` in the project page's properties. Everything here is
// pure.

import type { NoteMeta } from "../../lib/vault/types";

export interface Arrangement {
  /** What the person put in an order, by its key. */
  projectOrder: readonly string[];
  /** The keys pinned to the top of the list. */
  pinnedProjects: readonly string[];
  /** The keys of projects that were pages when the window opened: their rows stand where they stood, among the pages. */
  stays?: ReadonlySet<string>;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const byTitle = (a: NoteMeta, b: NoteMeta) => collator.compare(a.title, b.title) || collator.compare(a.path, b.path);

/** A project's name in the preferences, its folder under `projects/`; of a page in no project its path. */
export const projectKey = (note: NoteMeta): string => note.project ?? note.path;

const PROJECT_PAGE = /^projects\/([^/]+)\/_project\.md$/;

/** The same of what is at `path`, as a row at the top of the sidebar: a page that lies in a project is no project. */
export const keyOfPath = (path: string): string => PROJECT_PAGE.exec(path)?.[1] ?? path;

/** What is pinned, pages and projects together: by path, and by key. */
interface Pins {
  pinnedPages: readonly string[];
  pinnedProjects: readonly string[];
}
export const pinnedPaths = ({ pinnedPages, pinnedProjects }: Pins): string[] => [...pinnedPages, ...pinnedProjects.map((folder) => `projects/${folder}/_project.md`)];
export const pinnedKeys = (pins: Pins): string[] => pinnedPaths(pins).map(keyOfPath);

interface Lists extends Pins {
  favourites: readonly string[];
  projectOrder: readonly string[];
}

/** What changes in the lists once the note at `from` is at `to` (null: nowhere). Its pin and its place go along, also as a page
 * becomes a project or a project a page again. What goes away keeps its place in the order, for when it comes back. */
export function followed(lists: Lists, from: string, to: string | null): { [K in keyof Lists]?: string[] } {
  const out: { [K in keyof Lists]?: string[] } = {};
  if (from === to) return out;
  const follow = (list: readonly string[], was: string, now: string | null) => list.filter((n) => n !== now).flatMap((n) => (n !== was ? [n] : now === null ? [] : [now]));
  const [was, now] = [keyOfPath(from), to === null ? null : keyOfPath(to)];
  if (lists.favourites.includes(from)) out.favourites = follow(lists.favourites, from, to);
  const pins = was === from ? "pinnedPages" : "pinnedProjects";
  if (lists[pins].includes(was)) {
    const then = now === null || (now === to) === (was === from) ? pins : now === to ? "pinnedPages" : "pinnedProjects";
    out[pins] = follow(lists[pins], was, then === pins ? now : null);
    if (then !== pins && now !== null) out[then] = [...lists[then].filter((n) => n !== now), now];
  }
  if (now !== null && now !== was && lists.projectOrder.includes(was)) out.projectOrder = follow(lists.projectOrder, was, now);
  return out;
}

/** Whether the project page says the project is archived. */
export function isArchived(note: NoteMeta): boolean {
  const value = note.props.archived;
  return value === true || (typeof value === "string" && value.trim().toLowerCase() === "true");
}

/** Projects still in use and archived ones, each in the order given. */
export function partitionArchived(projects: readonly NoteMeta[]): { active: NoteMeta[]; archived: NoteMeta[] } {
  const active: NoteMeta[] = [];
  const archived: NoteMeta[] = [];
  for (const note of projects) (isArchived(note) ? archived : active).push(note);
  return { active, archived };
}

/** Those of `notes` that have a place in the order, as it has them, and the others as they came. */
function byPlace(notes: readonly NoteMeta[], order: readonly string[]): { placed: NoteMeta[]; fresh: NoteMeta[] } {
  const rank = new Map<string, number>();
  order.forEach((key, i) => {
    if (!rank.has(key)) rank.set(key, i);
  });
  const placed = notes.filter((n) => rank.has(projectKey(n)));
  placed.sort((a, b) => rank.get(projectKey(a))! - rank.get(projectKey(b))! || byTitle(a, b));
  return { placed, fresh: notes.filter((n) => !rank.has(projectKey(n))) };
}

/** Projects in the order every list shows them: pinned ones first, then
 * the rest. Each group follows the arranged order, with projects nobody
 * arranged yet after the arranged ones, by title. Names of projects that
 * are not there are ignored, and no project is ever left out. */
export function arrangeProjects(projects: readonly NoteMeta[], prefs: Arrangement): NoteMeta[] {
  const { placed, fresh } = byPlace(projects, prefs.projectOrder);
  const all = [...placed, ...fresh.sort(byTitle)];
  const pins = new Set(prefs.pinnedProjects);
  return [...all.filter((n) => pins.has(projectKey(n))), ...all.filter((n) => !pins.has(projectKey(n)))];
}

/** The projects and the pages (by title already) that are in no other page, in one list, as the sidebar has them: in the same
 * order as projects alone, and after those with a place the projects without one, and then the pages, with the projects that
 * stay among them. `rest` are these last, of which a long list shows the first. */
export function arrangeTop(projects: readonly NoteMeta[], pages: readonly NoteMeta[], prefs: Arrangement): { kept: NoteMeta[]; rest: NoteMeta[] } {
  const { placed } = byPlace([...projects, ...pages], prefs.projectOrder);
  const pins = new Set(prefs.pinnedProjects);
  const isPinned = (n: NoteMeta) => pins.has(projectKey(n));
  const { fresh } = byPlace(projects, prefs.projectOrder);
  const stay = fresh.filter((n) => prefs.stays?.has(projectKey(n)));
  const first = [...placed, ...fresh.filter((n) => !stay.includes(n)).sort(byTitle)];
  const others = byPlace(pages, prefs.projectOrder).fresh;
  const last = stay.length > 0 ? [...others, ...stay].sort(byTitle) : others;
  return { kept: [...[...first, ...last].filter(isPinned), ...first.filter((n) => !isPinned(n))], rest: last.filter((n) => !isPinned(n)) };
}

/** A copy of `list` with the item at `from` moved to index `to` (clamped
 * to the list); a copy as it is when there is no item at `from`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length || !Number.isInteger(from)) return out;
  const [item] = out.splice(from, 1);
  out.splice(Math.min(Math.max(to, 0), out.length), 0, item!);
  return out;
}

/** Where the row at `from` lands when dropped at insertion `slot` (slot i
 * is just above row i; the last slot is below the last row). */
export const targetOf = (from: number, slot: number): number => (slot > from ? slot - 1 : slot);

/** The insertion slot that lands the row at `from` on index `to`. */
export const slotOf = (from: number, to: number): number => (to > from ? to + 1 : to);

/** The rows the shown one at `index` may move among: the pinned ones
 * at the top, or the rest. Bounds are inclusive. */
export function groupOf(shown: readonly string[], pinned: readonly string[], index: number): { start: number; end: number } {
  const pins = new Set(pinned);
  const count = shown.filter((key) => pins.has(key)).length;
  return index < count ? { start: 0, end: count - 1 } : { start: count, end: shown.length - 1 };
}

/** Where `key` may stand among `others`, the rows beside it as they are shown, when `to` is asked for: with the pinned ones at the top, or below them. */
export function placeFor(others: readonly string[], pinned: readonly string[], key: string, to: number): number {
  const pins = new Set(pinned);
  const count = others.filter((k) => pins.has(k)).length;
  return pins.has(key) ? Math.min(Math.max(to, 0), count) : Math.min(Math.max(to, count), others.length);
}

/**
 * The new `projectOrder` once `key` stands at place `to` of the list, `others`
 * being the rows beside it as they are shown. It gets a place, and so do the
 * rows above it in its group; what is below them without one stays by title,
 * and so does what is new later. Names not shown (archived projects, what is
 * in the trash) keep their place, so an archived project comes back where it
 * was. The list then shows exactly what was asked for.
 */
export function placeAt(prefs: Arrangement, others: readonly string[], key: string, to: number): string[] {
  const pins = new Set(prefs.pinnedProjects);
  const group = others.filter((k) => k !== key && pins.has(k) === pins.has(key));
  const at = placeFor(others, prefs.pinnedProjects, key, to) - (pins.has(key) ? 0 : others.length - group.length);
  const order = prefs.projectOrder.filter((k) => k !== key);
  const [above, below] = [group.slice(0, at), group[at]];
  for (const k of above) if (!order.includes(k)) order.push(k);
  // Those with a place are always above those without one.
  if (below !== undefined && order.includes(below)) order.splice(order.indexOf(below), 0, key);
  else order.splice(above.length > 0 ? order.indexOf(above.at(-1)!) + 1 : order.length, 0, key);
  return order;
}

/** The new `projectOrder` after the shown one at `from` moved to `to`, kept within its group. */
export function reorder(prefs: Arrangement, shown: readonly string[], from: number, to: number): string[] {
  const key = shown[from];
  if (key === undefined) return [...prefs.projectOrder];
  const others = shown.filter((_, i) => i !== from);
  const target = placeFor(others, prefs.pinnedProjects, key, to);
  return target === from ? [...prefs.projectOrder] : placeAt(prefs, others, key, target);
}
