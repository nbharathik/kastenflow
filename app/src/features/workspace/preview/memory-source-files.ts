// The browser preview's part for a PDF's file and for many highlights at once
// (kasten-core's engine/source_files.rs and engine/source_marks.rs): renamed,
// trashed and restored with its highlights file, and what names it follows.

import type { Highlight, NewHighlight, SourceRenamed } from "../../../lib/vault/source-types";
import type { NoteFile, Trashed } from "../../../lib/vault/types";
import { MANAGED_BIB } from "../../../lib/vault/reference-types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { relinkBoards } from "./board-extras";
import { setFields } from "./bib-edit";
import { checkNew, linkPath, quoted, sidecarOf, stemOf } from "./highlight-cards";
import { MemorySourceNotes } from "./memory-source-notes";
import { highlightOf, newItem, partsOf, type Item } from "./memory-sources";
import { newId, slugify, stamps } from "./vault-text";

const AT_ONCE = 5_000;
const isPdfPath = (path: string) => /^sources\/.+\.pdf$/i.test(path);
const bare = (text: string) => text.replace(/[\s\-\u00ad\u2010\u2011]/g, "");
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with the paths of the PDF at `from`, as links and frontmatter write them, leading to `to`. */
export function followPdf(text: string, from: string, to: string): string {
  let out = text;
  for (const form of new Set([from, linkPath(from), from.split("/").map(encodeURIComponent).join("/")])) {
    out = out.replace(new RegExp(`(kasten:pdf/|(?:\\.\\./)+|\\[\\[|\\]\\(|: "?)${escaped(form)}(?=[?#)\\]|>"\\s,}]|$)`, "g"), (_, before: string) => before + (form === from ? to : linkPath(to)));
  }
  return out;
}

export class MemorySourceFiles extends MemorySourceNotes {
  /** The bytes of trashed PDFs, or how a sample is read, by where they are in the trash. */
  private readonly trashedPdfs = new Map<string, () => Promise<Uint8Array>>();
  /** Highlights taken out in this session, with where they stood. */
  private readonly removed: { source: string; at: number; item: Item }[] = [];

  async addHighlights(source: string, highlights: NewHighlight[], linked: boolean): Promise<Highlight[]> {
    if (highlights.length > AT_ONCE) throw new Error(`At most ${AT_ONCE} highlights go in at once`);
    highlights.forEach(checkNew);
    const doc = this.existing(source);
    const created = stamps(this.now()).rfc3339;
    const items = highlights.map((h) => newItem(newId(this.now()), h, created));
    if (linked && items.length > 1) {
      const said = items.flatMap((item) => (typeof item.comment === "string" ? [item.comment] : []));
      for (const item of items) {
        delete item.comment;
        item.group = items[0]!.id;
      }
      if (said.length) items[0]!.comment = said.join("\n\n");
    }
    doc.highlights.push(...items);
    if (items.length) this.saveDoc(source, doc);
    return items.flatMap((item) => highlightOf(item) ?? []);
  }

  override async removeHighlight(source: string, id: string): Promise<void> {
    const doc = this.existing(source);
    const taken = partsOf(doc, id).map((item) => ({ source, at: doc.highlights.indexOf(item), item }));
    await super.removeHighlight(source, id);
    this.removed.push(...taken);
  }

  async putBackHighlights(source: string, highlights: Highlight[]): Promise<void> {
    const doc = this.existing(source);
    for (const h of highlights) if (doc.highlights.some((item) => item.id === h.id)) throw new Error(`The highlight ${h.id} is there already, so it was not put back over it`);
    const back = highlights.map((h) => {
      const known = this.removed.findLast((r) => r.source === source && r.item.id === h.id);
      if (known) return known;
      const { cardId, card: _, comment, group, created, ...rest } = h;
      return { at: Infinity, item: { ...rest, ...(comment ? { comment } : {}), ...(created ? { created } : {}), ...(group ? { group } : {}), ...(cardId ? { card_id: cardId } : {}) } };
    });
    for (const { at, item } of back.sort((a, b) => a.at - b.at)) doc.highlights.splice(Math.min(at, doc.highlights.length), 0, item);
    this.saveDoc(source, doc);
  }

  async rereadHighlights(source: string, texts: { id: string; text: string }[]): Promise<Highlight[]> {
    const doc = this.existing(source);
    const quoteOf = (id: string) => partsOf(doc, id).map((part) => String(part.text)).join(" ");
    let changed = false;
    for (const { id, text } of texts) {
      const item = doc.highlights.find((h) => h.id === id);
      const next = text.trim();
      if (!item || typeof item.text !== "string" || item.text === next || !bare(next) || bare(item.text) !== bare(next)) continue;
      const was = `> ${quoted(quoteOf(id))}`;
      item.text = next;
      changed = true;
      const card = (await this.withCards([highlightOf(item)!]))[0]?.card;
      if (!card) continue;
      const lines = this.get(card).text.split("\n");
      if (lines.filter((line) => line === was).length === 1) this.put(card, lines.map((line) => (line === was ? `> ${quoted(quoteOf(id))}` : line)).join("\n"));
    }
    if (changed) this.saveDoc(source, doc);
    return this.highlights(source);
  }

  private freeSource(name: string): string {
    for (let n = 1; ; n++) {
      const path = `sources/${n === 1 ? name : `${name}-${n}`}.pdf`;
      if (!this.has(path) && this.data.sidecars?.[sidecarOf(path)] === undefined && !this.data.files[path.replace(/pdf$/, "md")]) return path;
    }
  }

  /** Takes the PDF out of the shelf; gives how to read it. */
  private takePdf(source: string): () => Promise<Uint8Array> {
    const [bytes, load] = [this.pdfs.get(source), this.samples.get(source)];
    this.pdfs.delete(source);
    this.samples.delete(source);
    return bytes ? async () => bytes : load!;
  }

  async renameSource(source: string, wanted: string): Promise<SourceRenamed> {
    const title = wanted.trim();
    if (!title) throw new Error("A title needs some text on one line, at most 300 characters");
    const doc = this.existing(source);
    const slug = slugify(title);
    const stem = stemOf(source);
    if (doc.title === title) return { path: source, title, relinked: [], commit: null };
    const fits = !slug || stem === slug || new RegExp(`^${escaped(slug)}-\\d+$`).test(stem);
    const path = fits ? source : this.freeSource(slug);
    doc.title = title;
    if (path === source) {
      this.saveDoc(source, doc);
      return { path, title, relinked: [], commit: null };
    }
    const load = this.takePdf(source);
    delete this.data.sidecars?.[sidecarOf(source)];
    this.addSampleSource(path, load);
    this.saveDoc(path, doc);
    const relinked = Object.keys(this.data.files).filter((note) => {
      const { text } = this.data.files[note]!;
      const { prefix, body } = splitFrontmatter(text);
      const next = followPdf(prefix, source, path) + followPdf(body, source, path);
      if (next === text) return false;
      this.put(note, next);
      return true;
    });
    relinkBoards(this.data.boards, [[source, path]]);
    const { managed } = await this.bibliography();
    for (const entry of managed.entries) {
      const file = entry.fields.file ?? "";
      const next = file.split(source).join(path);
      if (next !== file) this.bibFiles[MANAGED_BIB] = setFields(this.bibFiles[MANAGED_BIB]!, entry.key, { file: next });
    }
    this.persist();
    return { path, title, relinked, commit: null };
  }

  async trashSource(source: string): Promise<string> {
    const side = sidecarOf(source);
    const doc = this.existing(source);
    const when = this.freeStamp();
    const trashed = `.trash/${when}/${source}`;
    const quotes = doc.highlights.flatMap((item) => {
      const h = highlightOf(item);
      return h ? [`> ${h.text}`, ...(h.comment ? [h.comment] : [])] : [];
    });
    this.data.trash[trashed] = { text: quotes.join("\n\n") || "A PDF without highlights.", when, original: source };
    const kept = this.data.sidecars?.[side];
    if (kept !== undefined) {
      this.data.trash[`.trash/${when}/${side}`] = { text: kept, when, original: side };
      delete this.data.sidecars![side];
    }
    this.trashedPdfs.set(trashed, this.takePdf(source));
    this.persist();
    return trashed;
  }

  async restoreSource(trashed: string): Promise<string> {
    const entry = this.data.trash[trashed];
    if (!entry || !isPdfPath(entry.original)) throw new Error(`No PDF at ${trashed}`);
    const load = this.trashedPdfs.get(trashed);
    if (!load) throw new Error("The preview keeps a trashed PDF only until the page is loaded again. Import it once more");
    const taken = this.has(entry.original) || this.data.sidecars?.[sidecarOf(entry.original)] !== undefined;
    const path = taken ? this.freeSource(stemOf(entry.original)) : entry.original;
    const side = `.trash/${entry.when}/${sidecarOf(entry.original)}`;
    const marks = this.data.trash[side];
    if (marks) (this.data.sidecars ??= {})[sidecarOf(path)] = marks.text;
    this.addSampleSource(path, load);
    this.trashedPdfs.delete(trashed);
    delete this.data.trash[side];
    delete this.data.trash[trashed];
    this.persist();
    return path;
  }

  /** A PDF is one row under its title; its highlights file is not listed apart. */
  override async listTrash(): Promise<Trashed[]> {
    return (await super.listTrash())
      .filter((item) => !item.original.endsWith(".highlights.json"))
      .map((item) => {
        if (!isPdfPath(item.original)) return item;
        const marks = this.data.trash[`.trash/${item.when}/${sidecarOf(item.original)}`]?.text;
        const title = marks ? (JSON.parse(marks) as { title?: unknown }).title : null;
        return { ...item, title: typeof title === "string" && title.trim() ? title.trim() : stemOf(item.original) };
      });
  }

  override async restore(trashed: string): Promise<NoteFile> {
    if (/\.pdf$/i.test(trashed)) throw new Error(`${trashed} is a PDF; restore it as one`);
    return super.restore(trashed);
  }
}
