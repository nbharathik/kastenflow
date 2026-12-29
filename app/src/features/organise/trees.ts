// The project's pages as they are and as they would be, as flat rows for the
// two trees of the dialog. A row says in a word what happens to its page.

import { NEW_PAGE } from "../../lib/vault/plan-types";
import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { rowsUnder } from "../workspace/tree";
import type { PlanView } from "./model";

export type Mark = "new" | "moved" | "renamed" | "merged" | "split" | "trash" | "out" | "in";

export interface TreeRow {
  /** The page's path now, `new:<id>` for one the plan makes, or `<path>#<n>` for a section that becomes a page. */
  id: string;
  title: string;
  depth: number;
  /** Its own emoji; none shows the icon of its kind. */
  icon: string | null;
  kind: string;
  mark: Mark | null;
  /** The mark in words. */
  said: string | null;
  /** The changes that touch it. */
  by: readonly string[];
}

interface Node {
  id: string;
  title: string;
  icon: string | null;
  kind: string;
  parent: string | null;
  mark: Mark | null;
  said: string | null;
  /** Sorts by title among its siblings; one that keeps its hand-made order has a place. */
  place: number;
}

export interface Trees {
  now: TreeRow[];
  after: TreeRow[];
}

/** A page lies under itself through its parents: it is not put there. */
function loops(nodes: ReadonlyMap<string, Node>, id: string, parent: string | null): boolean {
  for (let at = parent; at !== null; at = nodes.get(at)?.parent ?? null) if (at === id) return true;
  return false;
}

export function treesOf(view: PlanView, on: readonly string[], notes: readonly NoteMeta[]): Trees {
  const { project } = view.checked.plan;
  const home = notes.find((note) => note.kind === "project" && note.project === project);
  const now: TreeRow[] = [];
  const nodes = new Map<string, Node>();
  const seen = new Set<string>();
  const walk = (note: NoteMeta, parent: string | null, depth: number) => {
    rowsUnder(notes, note).forEach((child, place) => {
      if (seen.has(child.path)) return;
      seen.add(child.path);
      const same = { id: child.path, title: titleOf(child), icon: child.icon, kind: child.kind, mark: null, said: null };
      now.push({ ...same, depth, by: [] });
      nodes.set(child.path, { ...same, parent, place: parent === null || !note.childrenOrder?.length ? 0 : place });
      walk(child, child.path, depth + 1);
    });
  };
  if (home) walk(home, null, 0);

  const touched = new Map<string, string[]>();
  /** What each page's row says in "Now". The first word said stays: changes come with the strongest first. */
  const marks = new Map<string, [Mark, string]>();
  const touch = (path: string, id: string) => void touched.set(path, [...(touched.get(path) ?? []), id]);
  const say = (path: string, mark: Mark, said: string) => void (marks.has(path) || marks.set(path, [mark, said]));
  const mark = (path: string, how: Mark, said: string) => {
    const node = nodes.get(path);
    if (node && node.mark === null) Object.assign(node, { mark: how, said });
  };
  const under = (path: string): string[] => [path, ...[...nodes.values()].filter((node) => node.parent === path).flatMap((node) => under(node.id))];
  const drop = (paths: readonly string[]) => paths.forEach((path) => nodes.delete(path));

  const changes = on.map((id) => view.byId.get(id)!);
  for (const change of changes) if ("path" in change) touch(change.path, change.id);
  // In the order the core makes them.
  for (const change of changes) {
    if (change.do !== "new_page") continue;
    const id = NEW_PAGE + change.id;
    touch(id, change.id);
    nodes.set(id, { id, title: change.title, icon: null, kind: "page", parent: change.parent ?? null, mark: "new", said: "new", place: 0 });
  }
  for (const change of changes) {
    if (change.do !== "split") continue;
    const names = change.headings?.length ? change.headings : ["A sub-page for each section"];
    say(change.path, "split", "split");
    names.forEach((title, n) => {
      const id = `${change.path}#${n}`;
      touch(id, change.id);
      nodes.set(id, { id, title, icon: null, kind: "page", parent: change.path, mark: "new", said: "new", place: n });
    });
  }
  for (const change of changes) {
    if (change.do !== "move") continue;
    const out = change.project !== project;
    const said = out ? `to ${view.projectName(change.project)}` : "moved in";
    under(change.path).forEach((path) => say(path, "out", said));
  }
  for (const change of changes) {
    if (change.do !== "nest") continue;
    const node = nodes.get(change.path);
    const parent = change.parent ?? null;
    if (!node || loops(nodes, change.path, parent)) continue;
    Object.assign(node, { parent, place: 0 });
    mark(change.path, "moved", "moved");
    say(change.path, "moved", "moves");
  }
  for (const change of changes) {
    if (change.do !== "rename") continue;
    const node = nodes.get(change.path);
    if (!node) continue;
    node.title = change.title;
    if (node.mark === "moved") node.said = "moved, renamed";
    else mark(change.path, "renamed", "renamed");
    say(change.path, "renamed", "new name");
  }
  for (const change of changes) if (change.do === "move" && change.project !== project) drop(under(change.path));
  for (const change of changes) {
    if (change.do !== "merge") continue;
    touch(change.into, change.id);
    mark(change.into, "in", change.from.length === 1 ? "1 merged in" : `${change.from.length} merged in`);
    for (const path of change.from) {
      touch(path, change.id);
      marks.set(path, ["trash", `into ${view.nameOf(change.into)}`]);
      // A merge needs a change for each sub-page, so none is left here; one that is would stand without a page above it.
      for (const node of nodes.values()) if (node.parent === path) node.parent = null;
      nodes.delete(path);
    }
  }
  for (const change of changes) {
    if (change.do !== "trash") continue;
    for (const path of under(change.path)) {
      marks.set(path, ["trash", "trash"]);
      nodes.delete(path);
    }
  }

  const rows = (row: TreeRow): TreeRow => {
    const [how, said] = marks.get(row.id) ?? [null, null];
    return { ...row, mark: how, said, by: touched.get(row.id) ?? [] };
  };
  return { now: now.map(rows), after: flat(nodes, touched) };
}

/** The nodes as rows, each under its page: pages before cards, by title, as the sidebar has them. */
function flat(nodes: ReadonlyMap<string, Node>, touched: ReadonlyMap<string, readonly string[]>): TreeRow[] {
  const inside = new Map<string | null, Node[]>();
  for (const node of nodes.values()) {
    const parent = node.parent !== null && nodes.has(node.parent) ? node.parent : null;
    const list = inside.get(parent);
    if (list) list.push(node);
    else inside.set(parent, [node]);
  }
  const card = (node: Node) => (node.kind === "card" ? 1 : 0);
  const out: TreeRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    const list = (inside.get(parent) ?? []).sort((a, b) => (parent === null ? card(a) - card(b) : 0) || a.place - b.place || a.title.localeCompare(b.title));
    for (const { id, title, icon, kind, mark, said } of list) {
      out.push({ id, title, icon, kind, mark, said, depth, by: touched.get(id) ?? [] });
      walk(id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}
