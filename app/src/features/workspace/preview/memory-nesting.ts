// The browser preview's pages inside pages and copies, on MemoryNotes, as
// kasten-core's moving.rs has them: a page goes inside another page, moving
// to that page's project or the library with its sub-pages, or comes out to
// be a page of its own where it is; and a note is copied beside itself. A page
// of the library becomes a project with them (engine/into_project.rs).
// A page goes to the trash with its sub-pages and comes back with them, as
// in kasten-core's trash.rs.

import type { NoteFile, NoteMeta, Placed, Trashed } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { setFrontmatterKey, yamlList } from "../../pages/page/page-meta";
import { isArchived } from "../project-order";
import { arranged } from "../tree-order";
import { relinkBoards } from "./board-extras";
import { propsBlock, propsOf } from "./memory-extras";
import { eolOf, folderOf, isCard, metaFor } from "./memory-notes";
import { MemorySteps } from "./memory-steps";
import { keyBlocks, newId, slugify, stamps } from "./vault-text";

/** The frontmatter of what is made out of a page, a copy or a template: one page of a vault can be Home, and what is made out of it is not (`not_home` in kasten-core's props.rs). */
export function notHome(prefix: string, eol: "\n" | "\r\n"): string {
  const { home, ...rest } = propsOf(prefix);
  return home === true ? withProps(prefix, rest, eol) : prefix;
}

/** The frontmatter with these properties and no others. */
function withProps(prefix: string, props: Record<string, unknown>, eol: "\n" | "\r\n"): string {
  const block = propsBlock(props, eol);
  return setFrontmatterKey(prefix, "props", block === null ? null : "\u0000", eol, true).replace("props: \u0000", `props:${block}`);
}

/** Where `fileNote` puts a note that goes back to the inbox. */
const INBOX = Symbol("inbox");

/** `root` and every sub-page below it. */
function subtree(notes: readonly NoteMeta[], root: NoteMeta): NoteMeta[] {
  const out = [root];
  for (let i = 0; i < out.length; i++) {
    const id = out[i]!.id;
    if (id) out.push(...notes.filter((n) => n.parent === id && !out.some((o) => o.path === n.path)));
  }
  return out;
}

/** What is directly inside the page `holder`: its sub-pages, and in a project's page what lies in the project and is in no other page. */
function inside(notes: readonly NoteMeta[], holder: NoteMeta): NoteMeta[] {
  const holders = new Set(notes.flatMap((n) => (n.id && ["page", "project"].includes(n.kind) ? [n.id] : [])));
  const own = (n: NoteMeta) => holder.kind === "project" && n.project === holder.project && ["page", "card"].includes(n.kind) && !(n.parent && holders.has(n.parent));
  return notes.filter((n) => n.path !== holder.path && ((n.parent !== null && n.parent === holder.id) || own(n)));
}

/** Whether the page at `path` is `note` or somewhere inside it. */
function within(notes: readonly NoteMeta[], note: NoteMeta, path: string): boolean {
  const out = new Set([note.path]);
  for (const at of out) {
    const page = notes.find((n) => n.path === at);
    for (const n of page ? inside(notes, page) : []) out.add(n.path);
  }
  return out.has(path);
}

/** For each of one trashing's files, the ones below it: sub-pages whose
 * parent, or parent's parent, went with it. */
function belowIn(metas: readonly (NoteMeta | null)[]): number[][] {
  return metas.map((_, top) => {
    const seen = new Set([top]);
    const queue = [top];
    for (let i = 0; i < queue.length; i++) {
      const id = metas[queue[i]!]?.id;
      if (!id) continue;
      metas.forEach((m, j) => {
        if (m?.parent === id && !seen.has(j)) {
          seen.add(j);
          queue.push(j);
        }
      });
    }
    return queue.slice(1);
  });
}

export class MemoryNesting extends MemorySteps {
  async move(path: string, project: string | null): Promise<Placed> {
    return this.fileNote(path, project);
  }

  async moveToInbox(path: string): Promise<Placed> {
    return this.fileNote(path, INBOX);
  }

  /** Files a note and its sub-pages in a project, the library or the inbox. */
  private async fileNote(path: string, project: string | null | typeof INBOX): Promise<Placed> {
    const note = this.get(path);
    if (["journal", "project", "template"].includes(note.meta.kind)) throw new Error(`A ${note.meta.kind} note cannot move`);
    if (typeof project === "string" && (slugify(project) !== project || !Object.keys(this.data.files).some((p) => p.startsWith(`projects/${project}/`))))
      throw new Error(`No project called ${project}`);
    const notes = await this.list();
    if (typeof project === "string" && within(notes, note.meta, `projects/${project}/_project.md`)) throw new Error("A page cannot go inside itself or its own sub-page");
    const tree = [note.meta];
    for (let i = 0; i < tree.length; i++) {
      const id = tree[i]!.id;
      if (id) tree.push(...notes.filter((n) => n.parent === id && !tree.some((t) => t.path === n.path)));
    }
    let root = path;
    const moves: [string, string][] = [];
    for (const item of tree) {
      if (["journal", "project", "template"].includes(item.kind)) continue;
      const dir = project === INBOX ? "inbox" : project === null ? "library" : `projects/${project}/${isCard(item.kind) ? "cards" : "pages"}`;
      if (folderOf(item.path) === dir) continue;
      const stem = item.path.slice(item.path.lastIndexOf("/") + 1).replace(/\.md$/, "");
      const target = this.freePath(dir, stem);
      const file = this.data.files[item.path]!;
      delete this.data.files[item.path];
      this.data.files[target] = file;
      this.carry(item.path, target);
      moves.push([item.path, target]);
      if (item.path === path) root = target;
    }
    // A sub-page moved on its own leaves its parent, when that stays elsewhere.
    const parent = note.meta.parent ? notes.find((n) => n.id === note.meta.parent && n.path !== path) : undefined;
    if (root !== path && parent && folderOf(parent.path) !== folderOf(root)) {
      const file = this.data.files[root]!;
      const { prefix, body } = splitFrontmatter(file.text);
      this.data.files[root] = { ...file, text: setFrontmatterKey(prefix, "parent", null, eolOf(file.text)) + body };
    }
    relinkBoards(this.data.boards, moves);
    const relinked = this.keep(notes, await this.list(), new Map(moves));
    this.persist();
    return { ...this.get(root), moves, relinked };
  }

  /** Moves a note to the trash with every sub-page below it, as one
   * change; answers where the note went. */
  override async trash(path: string): Promise<string> {
    if (!path.endsWith(".md")) return super.trash(path);
    const going = subtree(await this.list(), this.get(path).meta).map((n) => n.path);
    const when = this.freeStamp();
    for (const p of going) {
      this.data.trash[`.trash/${when}/${p}`] = { text: this.get(p).text, when, original: p };
      delete this.data.files[p];
    }
    this.persist();
    return `.trash/${when}/${path}`;
  }

  /** The trash, a sub-page that went with its parent counted in the
   * parent's `inside` rather than listed apart. */
  override async listTrash(): Promise<Trashed[]> {
    const all = await super.listTrash();
    const out: Trashed[] = [];
    for (const when of new Set(all.map((t) => t.when))) {
      const group = all.filter((t) => t.when === when);
      const metas = group.map((t) => (t.original.endsWith(".md") ? metaFor(t.original, this.data.trash[t.trashed]!.text, 0) : null));
      const below = belowIn(metas);
      group.forEach((t, i) => {
        const above = below.flatMap((b, j) => (j !== i && b.includes(i) ? [j] : []));
        if (above.length === 0 || above.every((j) => below[i]!.includes(j))) out.push({ ...t, inside: below[i]!.length });
      });
    }
    return out;
  }

  /** Puts a trashed note back with the sub-pages that went with it. */
  override async restore(trashed: string): Promise<NoteFile> {
    const entry = this.data.trash[trashed];
    if (!entry) return super.restore(trashed);
    const group = Object.keys(this.data.trash).filter((k) => this.data.trash[k]!.when === entry.when && k.endsWith(".md"));
    const metas = group.map((k) => metaFor(this.data.trash[k]!.original, this.data.trash[k]!.text, 0));
    const top = group.indexOf(trashed);
    const note = await super.restore(trashed);
    for (const i of belowIn(metas)[top] ?? []) await super.restore(group[i]!);
    return note;
  }

  async nest(path: string, parent: string | null): Promise<Placed> {
    const note = this.get(path);
    if (!["page", "card", "project"].includes(note.meta.kind) || path.startsWith("templates/")) throw new Error(`A ${note.meta.kind} note cannot go inside a page`);
    if (parent === null) return { ...(note.meta.parent ? this.setParent(path, null) : note), moves: [], relinked: [] };
    const holder = this.get(parent);
    if (!["page", "project"].includes(holder.meta.kind) || parent.startsWith("templates/")) throw new Error("Only a page holds pages");
    if (within(await this.list(), note.meta, parent)) throw new Error("A page cannot go inside itself or its own sub-page");
    return this.step(async () => {
      const id = this.parentId(parent);
      // A project keeps its folder; only its page says where it is.
      const moved = note.meta.kind === "project" ? { ...note, moves: [], relinked: [] } : await this.move(path, holder.meta.project);
      return { ...this.setParent(moved.meta.path, id), moves: moved.moves, relinked: moved.relinked };
    });
  }

  pageToProject(path: string): Promise<Placed> {
    return this.step(() => this.intoProject(path));
  }

  /** Makes a page of the library a project, with its sub-pages in it. What would lose something by it stays a page, and then nothing is written. */
  private async intoProject(path: string): Promise<Placed> {
    const page = this.get(path);
    const notes = await this.list();
    const { prefix, body } = splitFrontmatter(page.text);
    const props = propsOf(prefix);
    const held = notes.some((n) => n.id !== null && n.id === page.meta.parent && n.path !== path && ["page", "project"].includes(n.kind));
    const layout = /^layout:\s*["']?(smart|talk)["']?\s*$/m.test(prefix);
    if (page.meta.kind !== "page" || folderOf(path) !== "library" || held || layout || props.home === true || isArchived(page.meta)) throw new Error("This page stays a page");
    const folder = this.newFolder(page.meta.title);
    const moves: [string, string][] = [];
    for (const note of subtree(notes, page.meta)) {
      const top = note.path === path;
      if (!top && (!note.path.startsWith("library/") || ["journal", "project", "template", "chat", "automation"].includes(note.kind))) continue;
      const stem = note.path.slice(note.path.lastIndexOf("/") + 1).replace(/\.md$/, "");
      const target = top ? `projects/${folder}/_project.md` : this.freePath(`projects/${folder}/${isCard(note.kind) ? "cards" : "pages"}`, stem);
      this.data.files[target] = this.data.files[note.path]!;
      delete this.data.files[note.path];
      this.carry(note.path, target);
      moves.push([note.path, target]);
    }
    const at = moves[0]![1];
    const eol = eolOf(page.text);
    const says = (key: string) => keyBlocks(prefix).some(([name]) => name === key);
    let next = says("type") ? setFrontmatterKey(prefix, "type", "project", eol) : prefix;
    if (!says("title") && page.meta.title !== folder) next = setFrontmatterKey(next, "title", page.meta.title, eol);
    // It looks as it did: a project's home comes above the text once the person asks for it.
    if (!("home" in props)) next = withProps(next, { ...props, home: false }, eol);
    this.data.files[at] = { ...this.data.files[at]!, text: next + body };
    relinkBoards(this.data.boards, moves);
    const relinked = this.keep(notes, await this.list(), new Map(moves));
    this.persist();
    return { ...this.get(at), moves, relinked };
  }

  /** Stores the order of what is inside the page in its `children_order`, as
   * kasten-core does: only that key changes, unknown ids drop out, and the
   * sub-pages left out follow alphabetically. */
  async reorderChildren(parent: string, ids: string[]): Promise<NoteFile> {
    const holder = this.get(parent);
    if (!["page", "project"].includes(holder.meta.kind) || parent.startsWith("templates/")) throw new Error("Only a page holds pages");
    const kids = inside(await this.list(), holder.meta);
    const sorted = kids.sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
    // No ids at all goes back to alphabetical: the key is taken out.
    const stored =
      ids.length === 0
        ? []
        : arranged(ids, sorted)
            .map((n) => n.id)
            .filter((id): id is string => id !== null);
    const { prefix, body } = splitFrontmatter(holder.text);
    const next = setFrontmatterKey(prefix, "children_order", stored.length > 0 ? yamlList(stored) : null, eolOf(holder.text), true);
    return next === prefix ? holder : this.put(parent, next + body);
  }

  /** Copies a page or card beside itself as "<title> (copy)" with a new id
   * and times; every other key and the body stay byte for byte. */
  async duplicate(path: string): Promise<NoteFile> {
    const note = this.get(path);
    if (["journal", "project", "template"].includes(note.meta.kind)) throw new Error(`A ${note.meta.kind} note cannot be duplicated`);
    const title = `${note.meta.title} (copy)`;
    const eol = eolOf(note.text);
    const { prefix, body } = splitFrontmatter(note.text);
    const stamp = stamps(this.now()).stamp;
    let next = prefix;
    for (const [key, value] of [["id", newId(this.now())], ["title", title], ["created", stamp], ["updated", stamp]] as const) next = setFrontmatterKey(next, key, value, eol);
    next = notHome(next, eol);
    return this.put(this.freePath(folderOf(path), slugify(title)), next + body);
  }

  /** Sets the note's `parent` key, or takes it out; every other byte stays. */
  private setParent(path: string, id: string | null): NoteFile {
    const file = this.get(path);
    const { prefix, body } = splitFrontmatter(file.text);
    return this.put(path, setFrontmatterKey(prefix, "parent", id, eolOf(file.text)) + body);
  }
}
