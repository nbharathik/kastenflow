// The browser preview's stand-in for who proposes a plan: the rules of "Tidy
// this project" (kasten-core works them on the whole vault) and, in place of
// an agent, a plan that uses every kind of change there is, made from the
// pages the project really has. What it holds depends on the pages alone, so
// it is the same each time.

import { NEW_PAGE, type Plan, type PlanChange, type PlanWhat } from "../../../lib/vault/plan-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { tasksIn } from "../tasks";
import { contentHash, wikiLinks } from "./vault-text";

/** The most changes the stand-in proposes. */
const MANY = 80;
/** A page with this many sections is long. */
const LONG = 5;

export interface PlanPage {
  meta: NoteMeta;
  body: string;
  text: string;
}

/** A title without what a copy adds to it: "Budget (copy)" and "Budget 2" are "budget". */
const plainTitle = (title: string) => title.toLowerCase().replace(/\s*(?:\(copy\)|\bcopy|\(\d+\)|\s\d+)$/, "").trim();
const namesNothing = (title: string) => /^(?:untitled|new page|page)(?:[\s-]*\d+)?$/i.test(title.trim()) || /^\d{4}-\d{2}-\d{2}$/.test(title.trim());
const headingsOf = (body: string) => [...body.matchAll(/^## +(.+)$/gm)].map((found) => found[1]!.trim());
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The first heading or line of a page, as a title. */
function firstWords(body: string): string {
  const line = body.split(/\r?\n/).find((one) => one.trim());
  return (line ?? "").replace(/^[#>\-*\s]+(?:\[.\]\s*)?/, "").replace(/[[\]|*_`]/g, "").replace(/[.:]$/, "").trim().slice(0, 60);
}

/** `pages` are those of the project, `all` every note. With `agent` the plan goes past what rules can see. */
export function samplePlan(project: string, pages: readonly PlanPage[], all: readonly NoteMeta[], agent: boolean): Plan {
  const changes: PlanChange[] = [];
  const add = (what: PlanWhat, why: string): string => {
    const id = `c${changes.length + 1}`;
    changes.push({ ...what, id, why });
    return id;
  };
  // By name, so that of two copies the first one, "Budget" and not "Budget 2", is kept.
  const free = pages.filter(({ meta }) => !meta.locked && (meta.kind === "page" || meta.kind === "card")).sort((a, b) => a.meta.title.localeCompare(b.meta.title));
  const gone = new Set<string>();
  const placed = new Set<string>();
  const stays = () => free.filter(({ meta }) => !gone.has(meta.path));

  for (const { meta, body } of free) {
    if (body.trim() || all.some((other) => other.parent && other.parent === meta.id)) continue;
    gone.add(meta.path);
    add({ do: "trash", path: meta.path }, "Nothing is written in it");
  }
  const first = new Map<string, NoteMeta>();
  for (const { meta } of stays()) {
    const key = plainTitle(meta.title);
    if (!key || namesNothing(meta.title)) continue;
    const into = first.get(key);
    if (!into) first.set(key, meta);
    else {
      gone.add(meta.path);
      add({ do: "merge", into: into.path, from: [meta.path] }, "The same thing under two names");
    }
  }
  for (const { meta, body } of stays()) {
    const title = firstWords(body);
    if (namesNothing(meta.title) && title && !namesNothing(title)) add({ do: "rename", path: meta.path, title }, "The name says nothing; this is its first line");
  }
  const titles = new Set(all.map((note) => note.title.toLowerCase()));
  for (const { meta, body } of stays()) {
    for (const target of new Set(wikiLinks(body))) {
      const words = target.toLowerCase();
      if (titles.has(words) || /^\d{4}-/.test(words)) continue;
      const like = stays().find((other) => other.meta.path !== meta.path && (other.meta.title.toLowerCase().startsWith(words) || words.startsWith(other.meta.title.toLowerCase())));
      if (like) add({ do: "fix_link", path: meta.path, target, to: like.meta.path }, "The page it names is gone; this one is the closest");
    }
  }
  for (const { meta, body } of stays()) {
    const headings = headingsOf(body);
    if (headings.length >= LONG) add({ do: "split", path: meta.path, headings: headings.slice(0, LONG) }, `${headings.length} long sections on one page`);
  }
  if (agent) agentChanges();
  const kept = changes.slice(0, agent ? MANY : undefined);
  const named = new Set(kept.flatMap(pathsOf));
  return {
    project,
    note: agent ? "Gathers what belongs together, and puts what is there twice in one place." : null,
    changes: kept,
    seen: Object.fromEntries(pages.filter(({ meta }) => named.has(meta.path)).map(({ meta, text }) => [meta.path, contentHash(text)])),
  };

  function agentChanges(): void {
    // What a rule or an agent may get wrong: refused, each with its reason.
    const locked = pages.find(({ meta }) => meta.locked);
    if (locked) add({ do: "rename", path: locked.meta.path, title: `${locked.meta.title}, tidied` }, "Shorter to find");
    if (free.length > 0) add({ do: "trash", path: `projects/${project}/pages/old-plans.md` }, "Out of date");

    const other = all.filter((note) => note.kind === "project" && note.project !== project);
    for (const { meta, body } of stays()) {
      const home = other.find((one) => one.title.length > 3 && meta.title.toLowerCase().includes(one.title.toLowerCase()));
      if (!home?.project || placed.has(meta.path)) continue;
      placed.add(meta.path);
      add({ do: "move", path: meta.path, project: home.project }, `${body.trim() ? "It is" : "Its name is"} about ${home.title}`);
    }
    const lists = stays().filter(({ body }) => tasksIn(body).filter((task) => !task.done).length > 1).slice(0, 6);
    if (lists.length > 1) {
      const tasks = add({ do: "new_page", title: "Open tasks" }, "One place for what is left to do");
      for (const { meta, body } of lists)
        add({ do: "lift_tasks", path: meta.path, tasks: tasksIn(body).filter((task) => !task.done).map((task) => task.text), into: NEW_PAGE + tasks }, "Easy to miss at the end of a page");
    }
    const groups = new Map<string, PlanPage[]>();
    for (const page of stays()) {
      const tag = page.meta.tags[0];
      if (tag && !page.meta.parent && !placed.has(page.meta.path)) groups.set(tag, [...(groups.get(tag) ?? []), page]);
    }
    for (const [tag, members] of groups) {
      if (members.length < 3) continue;
      const known = stays().find(({ meta }) => meta.title.toLowerCase() === tag.toLowerCase());
      const parent = known?.meta.path ?? NEW_PAGE + add({ do: "new_page", title: upperFirst(tag) }, `${members.length} pages belong together`);
      for (const { meta } of members) if (meta.path !== parent) add({ do: "nest", path: meta.path, parent }, `About ${tag}, like the others in it`);
    }
    for (const { meta, body } of stays()) {
      const tag = [...groups.keys()].find((one) => !meta.tags.includes(one) && new RegExp(`\\b${one.replace(/[^\p{L}\p{N}]/gu, ".")}\\b`, "iu").test(body));
      if (tag) add({ do: "tag", path: meta.path, add: [tag] }, `It is about ${tag} too`);
      const linked = new Set(wikiLinks(body).map((target) => target.toLowerCase()));
      const named = stays().find((one) => one.meta.path !== meta.path && one.meta.title.length > 4 && !linked.has(one.meta.title.toLowerCase()) && body.toLowerCase().includes(one.meta.title.toLowerCase()));
      if (named) add({ do: "link", path: meta.path, to: named.meta.path, words: named.meta.title }, "Named in the text, not linked");
    }
    const longest = stays().sort((a, b) => b.meta.words - a.meta.words)[0];
    if (longest && longest.meta.words > 150) add({ do: "layout", path: longest.meta.path, layout: "sections" }, "Long: easier to read by sections");
  }
}

/** Every page a change names, by path; pages the plan makes too (`new:<id>`). */
export function pathsOf(change: PlanWhat): string[] {
  switch (change.do) {
    case "new_page":
      return change.parent ? [change.parent] : [];
    case "nest":
      return change.parent ? [change.path, change.parent] : [change.path];
    case "merge":
      return [change.into, ...change.from];
    case "link":
    case "fix_link":
      return [change.path, change.to];
    case "lift_tasks":
      return [change.path, change.into];
    default:
      return [change.path];
  }
}
