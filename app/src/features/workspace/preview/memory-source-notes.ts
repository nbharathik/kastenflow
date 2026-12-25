// The preview's notes page for a PDF (kasten-core's engine/source_notes.rs):
// an ordinary page known by its `highlights_of`, with the ids it was given in
// `highlights_taken`, so that a quotation the person deleted stays away.

import { readFlow, writeFlow, type Flow } from "../../../lib/flow-yaml";
import type { SourceChapter, SourceNotes } from "../../../lib/vault/source-types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { setFrontmatterKey } from "../../pages/page/page-meta";
import { MemoryProjectTrash } from "./memory-project-trash";
import { eolOf } from "./memory-notes";
import { linked, oneLine, passages, withPassages, type Passage } from "./source-notes-body";
import { stamps } from "./vault-text";

/** A key's value on its line of the frontmatter. */
function keyOf(prefix: string, key: string): Flow {
  const line = prefix.split(/\r?\n/).find((l) => l.startsWith(`${key}:`));
  return line ? readFlow(line.slice(key.length + 1)) : null;
}

export class MemorySourceNotes extends MemoryProjectTrash {
  async sourceNotes(source: string, chapters: SourceChapter[], date: string): Promise<SourceNotes> {
    const all = passages(await this.highlights(source));
    const notes = (await this.list()).filter((n) => n.kind !== "template").sort((a, b) => (a.created ?? "").localeCompare(b.created ?? "") || a.path.length - b.path.length);
    const known = notes.find((n) => keyOf(splitFrontmatter(this.get(n.path).text).prefix, "highlights_of") === source);
    if (known) {
      const page = this.get(known.path);
      const { prefix, body } = splitFrontmatter(page.text);
      const kept = keyOf(prefix, "highlights_taken");
      const taken = Array.isArray(kept) ? kept.map(String) : [];
      const onPage = new Set(linked(body));
      for (const { highlight, ids } of all) if (ids.some((id) => onPage.has(id)) && !ids.some((id) => taken.includes(id))) taken.push(highlight.id);
      const fresh = all.filter(({ ids }) => !ids.some((id) => taken.includes(id)));
      if (fresh.length === 0) return { note: page, added: 0, created: false, commit: null };
      return { note: this.gather(known.path, fresh, taken, chapters, source), added: fresh.length, created: false, commit: null };
    }
    const title = (await this.sources()).find((s) => s.path === source)?.title ?? source;
    if (all.length === 0) throw new Error(`Nothing is highlighted in “${title}” yet`);
    const made = await this.create({ kind: "page", title: `Notes on ${oneLine(title.replace(/[[\]|#]/g, " "))}`, date });
    return { note: this.gather(made.meta.path, all, [], chapters, source), added: all.length, created: true, commit: null };
  }

  private gather(path: string, fresh: Passage[], taken: string[], chapters: SourceChapter[], source: string) {
    const { text } = this.get(path);
    const eol = eolOf(text);
    const parts = splitFrontmatter(text);
    let prefix = setFrontmatterKey(parts.prefix, "highlights_of", writeFlow(source), eol, true);
    prefix = setFrontmatterKey(prefix, "highlights_taken", writeFlow([...taken, ...fresh.map((p) => p.highlight.id)]), eol, true);
    prefix = setFrontmatterKey(prefix, "updated", stamps(this.now()).stamp, eol);
    return this.put(path, prefix + withPassages(parts.body, fresh, chapters, source, path));
  }
}
