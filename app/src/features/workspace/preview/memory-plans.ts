// Plans for a project in the browser preview: checked and applied the way
// kasten-core does it (plan/, engine/plan_apply.rs), with the preview's own
// ops. The preview has no agents over MCP, so a proposal's plan is the
// stand-in's (plan-sample.ts), whatever its id.

import { NEW_PAGE, type CheckedPlan, type Plan, type PlanApplied, type PlanChange, type PlanStand } from "../../../lib/vault/plan-types";
import type { NoteFile, NoteMeta, VaultClient } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { tasksIn } from "../tasks";
import { pathsOf, samplePlan } from "./plan-sample";
import { contentHash } from "./vault-text";

type Host = Pick<VaultClient, "list" | "read" | "create" | "nest" | "move" | "rename" | "setTags" | "setMeta" | "trash" | "saveBody">;

const bodyOf = (note: NoteFile) => splitFrontmatter(note.text).body;
const quoted = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isNew = (path: string) => path.startsWith(NEW_PAGE);

/** The plan of `project`: the rules', or with `agent` the stand-in's. */
export async function planFor(host: Host, project: string, agent: boolean): Promise<CheckedPlan> {
  const all = await host.list();
  const pages = await Promise.all(
    all
      .filter((note) => note.project === project && note.kind !== "project")
      .map(async (meta) => {
        const note = await host.read(meta.path);
        return { meta, body: bodyOf(note), text: note.text };
      }),
  );
  return checked(host, samplePlan(project, pages, all, agent));
}

/** The project a proposal of the preview is about: the one with the most pages. */
export async function busiestProject(host: Host): Promise<string> {
  const counts = new Map<string, number>();
  for (const note of await host.list()) if (note.project) counts.set(note.project, (counts.get(note.project) ?? 0) + 1);
  const most = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (!most) throw new Error("There is no project to organise");
  return most[0];
}

/** A plan against the notes as they are now. */
async function checked(host: Host, plan: Plan): Promise<CheckedPlan> {
  const notes = await host.list();
  const byPath = new Map(notes.map((note) => [note.path, note]));
  const ids = new Set(plan.changes.map((change) => change.id));
  const stands: PlanStand[] = [];
  for (const change of plan.changes) {
    const paths = pathsOf(change);
    const changed: string[] = [];
    for (const path of paths) if (plan.seen[path] && byPath.has(path) && contentHash((await host.read(path)).text) !== plan.seen[path]) changed.push(path);
    const needs = [...new Set([...(change.needs ?? []), ...paths.filter(isNew).map((path) => path.slice(NEW_PAGE.length))])];
    stands.push({ id: change.id, refused: refusal(paths, needs, byPath, ids), needs, changed });
  }
  return { plan, stands, locked: notes.filter((note) => note.project === plan.project && note.locked).length, hidden: 0 };
}

function refusal(paths: string[], needs: string[], byPath: ReadonlyMap<string, NoteMeta>, ids: ReadonlySet<string>): string | null {
  for (const path of paths) {
    if (isNew(path)) continue;
    const note = byPath.get(path);
    if (!note) return `There is no page at ${path}`;
    if (note.locked) return `“${note.title}” is locked`;
  }
  return needs.every((id) => ids.has(id)) ? null : "It needs a change that is not in the plan";
}

/** The order changes are made in, whatever the plan's. */
const ORDER: PlanChange["do"][] = ["new_page", "split", "link", "fix_link", "lift_tasks", "tag", "layout", "rename", "move", "nest", "merge", "trash"];

/** Makes the ticked changes that still stand; `commit` is the caller's to give. */
export async function applyTo(host: Host, plan: Plan, ticked: readonly string[]): Promise<Omit<PlanApplied, "commit">> {
  const { stands } = await checked(host, plan);
  const stand = new Map(stands.map((one) => [one.id, one]));
  const titles = new Map((await host.list()).map((note) => [note.path, note.title]));
  const wanted = new Set(ticked);
  const left: PlanApplied["left"] = [];
  const why = (id: string): string | null => {
    const one = stand.get(id);
    if (!one || !wanted.has(id)) return "What it needs was not ticked";
    if (one.refused) return one.refused;
    if (one.changed[0]) return `“${titles.get(one.changed[0]) ?? one.changed[0]}” changed since the plan was made`;
    return one.needs.map(why).find((reason) => reason !== null) ?? null;
  };
  const able = plan.changes.filter(({ id }) => {
    const reason = wanted.has(id) ? why(id) : null;
    if (reason) left.push({ id, why: reason });
    return wanted.has(id) && !reason;
  });
  const trashed: PlanApplied["trashed"] = [];
  /** Where each page of the plan is by now. */
  const now = new Map<string, string>();
  const at = (path: string) => now.get(path) ?? path;
  const went = (moves: readonly (readonly [string, string])[]) => {
    for (const [from, to] of moves) {
      for (const [plans, where] of now) if (where === from) now.set(plans, to);
      if (![...now.values()].includes(to)) now.set(from, to);
    }
  };
  const write = async (path: string, change: (body: string) => string) => {
    const note = await host.read(at(path));
    await host.saveBody(note.meta.path, change(bodyOf(note)), note.hash);
  };
  const toTrash = async (path: string) => {
    trashed.push({ title: titles.get(path) ?? path, path });
    await host.trash(at(path));
  };
  const date = new Date().toISOString().slice(0, 10);
  const make = async (change: PlanChange): Promise<void> => {
    switch (change.do) {
      case "new_page": {
        const made = await host.create({ kind: "page", title: change.title, date, project: plan.project, parent: change.parent ? at(change.parent) : null, body: change.body });
        now.set(NEW_PAGE + change.id, made.meta.path);
        return;
      }
      case "split":
        for (const heading of change.headings ?? []) {
          let section = "";
          await write(change.path, (body) => {
            const from = body.search(new RegExp(`^## +${quoted(heading)}[ \\t]*$`, "m"));
            if (from < 0) return body;
            const rest = body.slice(from).replace(/^.*(?:\r?\n|$)/, "");
            const end = rest.search(/^#{1,2} /m);
            section = end < 0 ? rest : rest.slice(0, end);
            return `${body.slice(0, from)}[[${heading}]]\n\n${end < 0 ? "" : rest.slice(end)}`;
          });
          await host.create({ kind: "page", title: heading, date, parent: at(change.path), body: section });
        }
        return;
      case "link": {
        const title = titles.get(change.to) ?? "";
        const words = change.words ?? "";
        return write(change.path, (body) => {
          const found = words ? body.toLowerCase().indexOf(words.toLowerCase()) : -1;
          if (found < 0) return `${body.trimEnd()}\n\n[[${title}]]\n`;
          return `${body.slice(0, found)}[[${title}]]${body.slice(found + words.length)}`;
        });
      }
      case "fix_link":
        return write(change.path, (body) => body.replaceAll(`[[${change.target}]]`, `[[${titles.get(change.to) ?? change.target}]]`));
      case "lift_tasks": {
        const lines: string[] = [];
        await write(change.path, (body) => {
          const mine = tasksIn(body).filter((task) => !task.done && change.tasks.includes(task.text)).map((task) => task.line);
          const all = body.split("\n");
          lines.push(...mine.map((line) => all[line]!.trimStart()));
          return all.filter((_, line) => !mine.includes(line)).join("\n");
        });
        return write(change.into, (body) => `${body.trimEnd()}\n${lines.join("\n")}\n`.trimStart());
      }
      case "tag":
        return void (await host.setTags(at(change.path), change.add ?? [], change.remove ?? []));
      case "layout":
        return void (await host.setMeta(at(change.path), "layout", change.layout ?? null));
      case "rename": {
        const done = await host.rename(at(change.path), change.title);
        return went([[at(change.path), done.note.meta.path]]);
      }
      case "move":
        return went((await host.move(at(change.path), change.project ?? null)).moves);
      case "nest":
        return went((await host.nest(at(change.path), change.parent ? at(change.parent) : null)).moves);
      case "merge":
        for (const from of change.from) {
          const body = bodyOf(await host.read(at(from)));
          await write(change.into, (into) => `${into.trimEnd()}\n\n## ${titles.get(from)}\n\n${body.trim()}\n`);
          await toTrash(from);
        }
        return;
      case "trash":
        return toTrash(change.path);
    }
  };
  for (const kind of ORDER) for (const change of able) if (change.do === kind) await make(change);
  return { made: able.map((change) => change.id), left, trashed };
}
