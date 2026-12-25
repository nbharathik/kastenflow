// The browser preview's part for text that moves between pages: blocks of a
// page moved to another, and pages merged into one. Inside the app the core
// does these (engine/move_blocks.rs, engine/reshape.rs), in one commit; here
// the pages are texts in memory, and links to a heading or a block's name go
// along with it.

import { isoDay } from "../../../lib/dates";
import type { BlockLines, MergedNotes, MovedBlocks, MoveOps, MoveTo } from "../../../lib/vault/move-types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { Directory, fenceAfter, linkSpans, placeOf, type Fence } from "../links";
import { newPageHome } from "../page/new-page-home";
import { eolOf } from "./memory-notes";
import { MemoryProjectTrash } from "./memory-project-trash";

const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const headingKey = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** `text` without the indentation all of its lines share. */
export function outdented(text: string): string {
  const lines = text.split(/(?<=\n)/);
  const indents = lines.filter((l) => l.trim() !== "").map((l) => /^[ \t]*/.exec(l)![0]);
  let common = indents[0] ?? "";
  for (const indent of indents) while (!indent.startsWith(common)) common = common.slice(0, -1);
  return common ? lines.map((l) => (l.startsWith(common) ? l.slice(common.length) : l.trimStart())).join("") : text;
}

/** `body` and then `text`, a blank line between them. */
const withAfter = (body: string, text: string, eol: string) => (body.trim() === "" ? text : `${body.replace(/[\r\n]+$/, "")}${eol}${eol}${text}`);

/** The headings and `^names` in `text`, as links name them. */
export function namesIn(text: string): Set<string> {
  const names = new Set<string>();
  let fence: Fence | null = null;
  for (const line of text.split(/\r?\n/)) {
    const [after, marker] = fenceAfter(fence, line);
    fence = after;
    if (marker || fence) continue;
    const heading = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*$/.exec(line);
    if (heading) names.add(headingKey(heading[1]!));
    const name = /(?:^|\s)(\^[A-Za-z0-9-]+)\s*$/.exec(line);
    if (name) names.add(headingKey(name[1]!));
  }
  return names;
}

/** What is left of `body` without its lines `from` to `to`, and the text that was there. */
export function cutLines(body: string, { from, to }: BlockLines, link: string): { left: string; moved: string } {
  const lines = body.split(/(?<=\n)/);
  if (from < 0 || to < from || to >= lines.length) throw new Error("Those lines are not on this page");
  const eol = eolOf(body);
  const taken = lines.slice(from, to + 1);
  const [before, after] = [lines.slice(0, from), lines.slice(to + 1)];
  const item = ITEM.exec(taken[0]!);
  const others = item !== null && (ITEM.test(before.at(-1) ?? "") || /^\s+\S/.test(before.at(-1) ?? "") || ITEM.test(after[0] ?? ""));
  let start = before.join("");
  let mark = "";
  if (others) mark = `${item[1]}${item[2]} `;
  else if (start && !/(^|\n)\r?\n$/.test(start)) start += start.endsWith("\n") ? eol : eol + eol;
  const rest = after.join("");
  const gap = others || rest === "" || /^\r?\n/.test(rest) ? "" : eol;
  const text = outdented(taken.join(""));
  return { left: `${start}${mark}[[${link}]]${eol}${gap}${rest}`, moved: text.endsWith("\n") ? text : text + eol };
}

export class MemoryMoves extends MemoryProjectTrash implements MoveOps {
  /** Sends the links to `names` on the page at `from` (or to all of it, with null) to the page at `to`; the paths written. */
  private async sendLinks(from: string, names: Set<string> | null, to: string, title: string | null): Promise<string[]> {
    const notes = await this.list();
    const dir = new Directory(notes);
    const target = notes.find((n) => n.path === to)!;
    const written: string[] = [];
    for (const note of notes) {
      if (note.kind === "template") continue;
      const { prefix, body } = splitFrontmatter(this.get(note.path).text);
      let out = "";
      let last = 0;
      for (const [start, end] of linkSpans(body)) {
        const inner = body.slice(start, end);
        const [link = "", ...shown] = inner.split("|");
        const [name = "", ...rest] = link.split("#");
        const heading = rest.length > 0 ? rest.join("#") : null;
        const found = name.trim() === "" ? { note } : dir.resolve(name.trim(), placeOf(note));
        if (!found || !("note" in found) || found.note.path !== from) continue;
        if (names !== null && (heading === null || !names.has(headingKey(heading)))) continue;
        const goes = dir.targetFor(target, placeOf(note));
        const alias = shown.length > 0 ? shown.join("|") : goes.alias;
        const under = heading ?? title;
        out += `${body.slice(last, start)}${goes.target}${under ? `#${under}` : ""}${alias ? `|${alias}` : ""}`;
        last = end;
      }
      if (last === 0) continue;
      this.put(note.path, prefix + out + body.slice(last));
      written.push(note.path);
    }
    return written;
  }

  /** The preview keeps a version for each page and no commits, so there is none to undo (`commit` is null). */
  async moveBlocks(path: string, base: string, lines: BlockLines, to: MoveTo): Promise<MovedBlocks> {
    const source = this.get(path);
    if (source.hash !== base) throw new Error(`“${source.meta.title}” changed meanwhile`);
    if ("path" in to && to.path === path) throw new Error("Blocks cannot move to the page they are on");
    // Checked before a page is made for them.
    const { moved } = cutLines(splitFrontmatter(source.text).body, lines, "");
    const target = "path" in to ? this.get(to.path) : await this.create({ kind: "page", title: to.title, date: isoDay(new Date(this.now())), ...newPageHome(source.meta) });
    const link = new Directory(await this.list()).inner(target.meta, placeOf(source.meta));
    const eol = eolOf(target.text);
    const held = splitFrontmatter(target.text);
    this.put(target.meta.path, held.prefix + withAfter(held.body, moved.replace(/\r?\n/g, eol), eol));
    const now = splitFrontmatter(this.get(path).text);
    this.put(path, now.prefix + cutLines(now.body, lines, link).left);
    const relinked = await this.sendLinks(path, namesIn(moved), target.meta.path, null);
    return { note: this.get(path), page: this.get(target.meta.path).meta, relinked: relinked.filter((p) => p !== path && p !== target.meta.path), commit: null };
  }

  async mergeNotes(into: string, from: string[]): Promise<MergedNotes> {
    if (from.length === 0 || from.includes(into)) throw new Error("A page cannot be merged into itself");
    const sources = from.map((path) => this.get(path));
    const relinked = new Set<string>();
    const trashed: string[] = [];
    for (const source of sources) {
      const { title } = source.meta;
      for (const path of await this.sendLinks(source.meta.path, null, into, title)) relinked.add(path);
      const target = this.get(into);
      const { prefix, body } = splitFrontmatter(target.text);
      const eol = eolOf(target.text);
      const text = splitFrontmatter(this.get(source.meta.path).text).body.replace(/^[\r\n]+/, "").replace(/\r?\n/g, eol);
      this.put(into, prefix + withAfter(body, `## ${title}${eol}${eol}${text}`, eol));
      trashed.push(await this.trash(source.meta.path));
    }
    return { note: this.get(into), trashed, relinked: [...relinked].filter((p) => p !== into && !from.includes(p)), commit: null };
  }
}
