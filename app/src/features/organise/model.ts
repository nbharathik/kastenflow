// What the dialog knows of a plan, without React: which changes can be made,
// what a tick brings with it, the groups and the words of the rows, and which
// pages would go to the trash. The two trees are in trees.ts.

import { NEW_PAGE, type CheckedPlan, type PlanChange, type PlanKind, type PlanWhat } from "../../lib/vault/plan-types";
import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { goingWith } from "../workspace/tree";

/** The kinds in the order of their groups: what makes the most difference first. */
export const GROUPS: readonly (readonly [PlanKind, string])[] = [
  ["merge", "Merge"],
  ["trash", "To the trash"],
  ["new_page", "New pages"],
  ["nest", "Put inside a page"],
  ["move", "Move out of the project"],
  ["rename", "Rename"],
  ["split", "Split"],
  ["lift_tasks", "Gather tasks"],
  ["fix_link", "Repair links"],
  ["link", "Add links"],
  ["tag", "Tag"],
  ["layout", "Page layout"],
];
/** The last group: what cannot be made. */
export const REFUSED = "group:refused";

export interface PlanView {
  checked: CheckedPlan;
  byId: ReadonlyMap<string, PlanChange>;
  /** What each change needs, by id. */
  needs: ReadonlyMap<string, readonly string[]>;
  /** Why a change cannot be made, for those that cannot. */
  refused: ReadonlyMap<string, string>;
  /** The changes that can be made, in the plan's order. */
  able: readonly string[];
  /** A page's title, by its path or by `new:<id>`. */
  nameOf(path: string): string;
  projectName(folder: string | null | undefined): string;
}

/** Reads a checked plan. A change that needs one that cannot be made cannot be made either. */
export function viewOf(checked: CheckedPlan, notes: readonly NoteMeta[]): PlanView {
  const { changes } = checked.plan;
  const byId = new Map(changes.map((change) => [change.id, change]));
  const byPath = new Map(notes.map((note) => [note.path, note]));
  const folders = new Map(notes.flatMap((note) => (note.kind === "project" && note.project ? [[note.project, titleOf(note)] as const] : [])));
  const nameOf = (path: string): string => {
    const made = path.startsWith(NEW_PAGE) ? byId.get(path.slice(NEW_PAGE.length)) : undefined;
    if (made?.do === "new_page") return made.title;
    const note = byPath.get(path);
    return note ? titleOf(note) : path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
  };
  const needs = new Map(checked.stands.map((stand) => [stand.id, stand.needs.filter((id) => id !== stand.id)]));
  const refused = new Map<string, string>();
  for (const { id, refused: why, changed } of checked.stands) {
    if (why) refused.set(id, why);
    else if (changed.length > 0) refused.set(id, `${changed.map((path) => `“${nameOf(path)}”`).join(" and ")} changed since the plan was made`);
  }
  const view: PlanView = { checked, byId, needs, refused, able: [], nameOf, projectName: (folder) => (folder ? (folders.get(folder) ?? folder) : "Library") };
  // Until nothing more falls: what is needed may itself need something.
  for (let more = true; more; ) {
    more = false;
    for (const { id } of changes) {
      const lost = refused.has(id) ? undefined : needs.get(id)?.find((need) => refused.has(need) || !byId.has(need));
      if (lost === undefined) continue;
      const change = byId.get(lost);
      refused.set(id, change ? `Needs “${wordsOf(change, view)}”, which cannot be made` : "Needs a change that is not in the plan");
      more = true;
    }
  }
  return { ...view, able: changes.filter(({ id }) => !refused.has(id)).map(({ id }) => id) };
}

/** What is really ticked: what the person wants, less what needs something they do not want. */
export function ticked(view: PlanView, wanted: ReadonlySet<string>): string[] {
  const on = new Set(view.able.filter((id) => wanted.has(id)));
  for (let more = true; more; ) {
    more = false;
    for (const id of on) {
      if (view.needs.get(id)?.every((need) => on.has(need)) ?? true) continue;
      on.delete(id);
      more = true;
    }
  }
  return view.able.filter((id) => on.has(id));
}

/** `ids` ticked or unticked. A tick brings all it needs; what an untick takes along is still wanted, and comes back with it. */
export function want(view: PlanView, wanted: ReadonlySet<string>, ids: readonly string[], on: boolean): Set<string> {
  const next = new Set(wanted);
  const add = (id: string) => {
    if (view.refused.has(id)) return;
    next.add(id);
    for (const need of view.needs.get(id) ?? []) if (!next.has(need)) add(need);
  };
  for (const id of ids) {
    if (on) add(id);
    else next.delete(id);
  }
  return next;
}

/** The list's ticks went from `was` to `now`: what is wanted after it. */
export function wantFrom(view: PlanView, wanted: ReadonlySet<string>, was: readonly string[], now: readonly string[]): Set<string> {
  const [before, after] = [new Set(was), new Set(now)];
  const less = want(view, wanted, was.filter((id) => !after.has(id)), false);
  return want(view, less, now.filter((id) => !before.has(id)), true);
}

/** What an unticked change needs that is not ticked either, in words; null when it is only unticked. */
export function lacks(view: PlanView, id: string, on: ReadonlySet<string>): string | null {
  const need = view.needs.get(id)?.find((one) => !on.has(one));
  const change = need === undefined ? undefined : view.byId.get(need);
  return change ? `Needs “${wordsOf(change, view, true)}”` : null;
}

export interface PlanGroup {
  id: string;
  name: string;
  items: readonly string[];
}

export function groupsOf(view: PlanView): PlanGroup[] {
  const able = new Set(view.able);
  const { changes } = view.checked.plan;
  const out: PlanGroup[] = GROUPS.map(([kind, name]) => ({ id: `group:${kind}`, name, items: changes.filter((change) => change.do === kind && able.has(change.id)).map(({ id }) => id) }));
  out.push({ id: REFUSED, name: "Cannot be made", items: changes.filter(({ id }) => !able.has(id)).map(({ id }) => id) });
  return out.filter((group) => group.items.length > 0);
}

export const count = (many: number, one: string, more = `${one}s`): string => `${many.toLocaleString()} ${many === 1 ? one : more}`;

/** A change in words, for its row. `alone` says the kind too, where no group's name does. */
export function wordsOf(change: PlanChange, view: Pick<PlanView, "nameOf" | "projectName">, alone = false): string {
  const { nameOf } = view;
  const plain = (what: PlanWhat): [kind: string, words: string] => {
    switch (what.do) {
      case "new_page":
        return ["New page", what.parent ? `${what.title}, in ${nameOf(what.parent)}` : what.title];
      case "move":
        return ["Move", `${nameOf(what.path)} → ${view.projectName(what.project)}`];
      case "rename":
        return ["Rename", `${nameOf(what.path)} → ${what.title}`];
      case "nest":
        return ["Put inside", `${nameOf(what.path)} → ${what.parent ? nameOf(what.parent) : "Top of the project"}`];
      case "tag":
        return ["Tag", `${nameOf(what.path)}: ${[...(what.add ?? []).map((tag) => `#${tag}`), ...(what.remove ?? []).map((tag) => `no longer #${tag}`)].join(", ")}`];
      case "merge":
        return ["Merge", `${what.from.length > 2 ? `${nameOf(what.from[0]!)} and ${what.from.length - 1} more` : what.from.map(nameOf).join(", ")} → ${nameOf(what.into)}`];
      case "split":
        return ["Split", `${nameOf(what.path)} → ${what.headings?.length ? count(what.headings.length, "sub-page") : "A sub-page for each section"}`];
      case "trash":
        return ["Trash", nameOf(what.path)];
      case "link":
        return ["Link", `${nameOf(what.path)} → ${nameOf(what.to)}`];
      case "fix_link":
        return ["Repair a link", `In ${nameOf(what.path)}: ${what.target} → ${nameOf(what.to)}`];
      case "lift_tasks":
        return ["Gather tasks", `${count(what.tasks.length, "task")} from ${nameOf(what.path)} → ${nameOf(what.into)}`];
      case "layout":
        return ["Layout", `${nameOf(what.path)} → ${what.layout ? what.layout.charAt(0).toUpperCase() + what.layout.slice(1) : "The usual one"}`];
    }
  };
  const [kind, words] = plain(change);
  return alone ? `${kind}: ${words}` : words;
}

/** The pages a look at a change shows: for a merge what goes in and what it goes into, and where there are two ends, both. */
export function pagesOf(change: PlanWhat): string[] {
  switch (change.do) {
    case "merge":
      return [...change.from, change.into];
    case "link":
    case "fix_link":
      return [change.path, change.to];
    case "lift_tasks":
      return [change.path, change.into];
    case "new_page":
      return [];
    default:
      return [change.path];
  }
}

/** The pages in the trash once the ticked changes are made. The core makes both trash and merge wait for a page's sub-pages to have a place. */
export function trashOf(view: PlanView, on: readonly string[], notes: readonly NoteMeta[]): string[] {
  const out = new Set<string>();
  const parts = on.map((id) => view.byId.get(id));
  for (const change of parts) if (change?.do === "merge") for (const path of change.from) out.add(path);
  // A sub-page that the plan puts elsewhere has left before its parent goes.
  const stays = new Set(parts.flatMap((change) => (change?.do === "move" || change?.do === "nest" ? goingWith(notes, change.path) : [])));
  for (const change of parts) if (change?.do === "trash") for (const path of goingWith(notes, change.path)) if (!stays.has(path)) out.add(path);
  return [...out];
}

/** The quiet line under the title. */
export function factsOf(view: PlanView, on: number): string {
  const { plan, locked, hidden } = view.checked;
  const parts = [`${count(plan.changes.length, "change")}, ${on.toLocaleString()} ticked.`];
  const alone = [locked > 0 && count(locked, "locked page"), hidden > 0 && `${count(hidden, "page")} kept from AI`].filter(Boolean);
  if (alone.length > 0) parts.push(`${alone.join(" and ")} left alone.`);
  return parts.join(" ");
}
