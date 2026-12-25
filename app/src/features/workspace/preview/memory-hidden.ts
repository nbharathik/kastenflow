// The browser preview's part for "Hide from AI", as in kasten-core's `veil`
// and engine/hidden.rs: a page keeps its choice in its frontmatter, a
// project's page decides for its folder, and a folder, a deck, a board or a
// diagram has its choice beside the settings. No AI works on the preview's
// vault through a door, so here it only says what would be hidden.

import type { HiddenFromAi, HiddenOps } from "../../../lib/vault/hidden-types";
import type { DiagramMoved, NoteFile } from "../../../lib/vault/types";
import { holderOf, isHidden, isNote, placesOf, type Pages } from "../../hidden-from-ai/resolve";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { setFrontmatterKey } from "../../pages/page/page-meta";
import { eolOf } from "./memory-notes";
import { MemoryProjectTrash } from "./memory-project-trash";
import { HIDDEN_KEY } from "./note-meta";
import { stamps } from "./vault-text";

export class MemoryHidden extends MemoryProjectTrash implements HiddenOps {
  private hiddenPages(): Pages {
    const metas = Object.keys(this.data.files).map((path) => this.get(path).meta);
    const byPath = new Map(metas.map((meta) => [meta.path, meta]));
    const byId = new Map(metas.flatMap((meta) => (meta.id ? [[meta.id, meta] as const] : [])));
    return { at: (path) => byPath.get(path), byId: (id) => byId.get(id) };
  }

  async hiddenFromAi(): Promise<HiddenFromAi> {
    const pages = this.hiddenPages();
    const choices: Record<string, boolean> = { ...this.data.hidden };
    const notes = Object.keys(this.data.files);
    for (const path of notes) {
      const own = this.get(path).meta.hiddenFromAi;
      if (own !== undefined) choices[path] = own;
    }
    const files = [this.data.decks, this.data.boards, this.data.diagrams].flatMap((list) => Object.keys(list ?? {}));
    const places = placesOf(choices);
    return { choices, paths: [...notes, ...files].filter((path) => isHidden(path, choices, places, pages)) };
  }

  async setHiddenFromAi(path: string, hidden: boolean | null): Promise<NoteFile | null> {
    const at = holderOf(path.trim().replace(/^\/+|\/+$/g, ""), this.hiddenPages());
    if (isNote(at)) {
      const { text } = this.get(at);
      const { prefix, body } = splitFrontmatter(text);
      const eol = eolOf(text);
      const next = setFrontmatterKey(prefix, HIDDEN_KEY, hidden === null ? null : String(hidden), eol, true);
      return this.put(at, setFrontmatterKey(next, "updated", stamps(this.now()).stamp, eol) + body);
    }
    if (at.startsWith(".") || !this.holds(at)) throw new Error(`No note at ${at}`);
    this.keepChoice(at, hidden);
    return null;
  }

  /** Whether there is a file at `path`, or a folder with something in it. */
  private holds(path: string): boolean {
    const { files, decks, boards, diagrams } = this.data;
    return [files, decks, boards, diagrams].some((list) => Object.keys(list ?? {}).some((p) => p === path || p.startsWith(`${path}/`)));
  }

  private keepChoice(path: string, hidden: boolean | null): void {
    const kept = (this.data.hidden ??= {});
    if (hidden === null) delete kept[path];
    else kept[path] = hidden;
    this.persist();
    // The settings are no kind of file of their own: only the count of every change moves.
    this.touched();
  }

  /** A hidden diagram never comes into sight by being moved, renamed or copied. */
  private async along<T>(from: string, run: () => Promise<T>, to: (made: T) => string): Promise<T> {
    const hidden = (await this.hiddenFromAi()).paths.includes(from);
    const made = await run();
    if (hidden && to(made) !== from) this.keepChoice(to(made), true);
    return made;
  }

  override renameDiagram(path: string, title: string): Promise<DiagramMoved> {
    return this.along(path, () => super.renameDiagram(path, title), (made) => made.path);
  }

  override moveDiagram(path: string, project: string | null): Promise<DiagramMoved> {
    return this.along(path, () => super.moveDiagram(path, project), (made) => made.path);
  }

  override duplicateDiagram(path: string): Promise<string> {
    return this.along(path, () => super.duplicateDiagram(path), (made) => made);
  }
}
