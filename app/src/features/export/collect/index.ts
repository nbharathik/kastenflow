// Reads pages into an `ExportSet`: each page's Markdown as plain blocks, its pictures, properties and comments. Nothing in the vault
// changes. One that cannot be read ends the export with its name; a picture that cannot is said and stands as its words.

import { readPage } from "@kastenflow/web-viewer/render";

import { isoDay, readableDate } from "../../../lib/dates";
import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { sectionOf } from "../../pages/markdown/sections";
import { shortAuthors, workOf } from "../../references/labels";
import { titleOf } from "../../workspace/names";
import { childrenOf, noteAt, projectNotes } from "../../workspace/tree";
import { readLayout } from "../../workspace/page/page-layout";
import { languageOf } from "../language";
import type { StillContext } from "../stills/registry";
import type { ExportComment, ExportDoc, ExportJob, ExportSet } from "../types";
import { Assets } from "./assets";
import { expandPage } from "./expand";
import { iconOf, resolverFor, type CiteName, type VaultFiles } from "./resolver";

export interface CollectOptions extends ExportJob {
  theme: "light" | "dark";
  comments: boolean;
  facts: boolean;
  /** The language of a page that names none. */
  lang?: string | null;
  now?: Date;
}

/** Fields of a page's head that are the app's own and say nothing to a reader. */
const OWN = new Set(["id", "type", "title", "icon", "cover", "parent", "children_order", "template", "locked", "layout", "font", "width", "text", "opens", "language", "source_type"]);

export function wordsOf(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.map(wordsOf).filter(Boolean).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return Object.values(value).map(wordsOf).filter(Boolean).join(", ");
  // `[[Trip plan|the plan]]` reads as a person says it.
  const text = String(value).replace(/\[\[([^[\]]+)\]\]/g, (_, inner: string) => inner.split("|").at(-1)!.split("#")[0]!.replace(/^.*\//, ""));
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? readableDate(text) : text;
}

const nameOf = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replace(/[_-]+/g, " ");

export function factsOf(note: NoteMeta): ExportDoc["facts"] {
  const tags = note.tags.length > 0 ? [{ name: "Tags", text: note.tags.map((t) => `#${t}`).join(", ") }] : [];
  const props = Object.entries(note.props).filter(([key]) => !OWN.has(key) && key !== "tags");
  return [...tags, ...props.map(([key, value]) => ({ name: nameOf(key), text: wordsOf(value) }))].filter((fact) => fact.text !== "");
}

async function filesOf(client: VaultClient): Promise<VaultFiles> {
  // A list that cannot be read leaves names as they are written; the pages still come out.
  const or = <T>(read: Promise<T[]>): Promise<T[]> => read.catch(() => []);
  const [decks, boards, diagrams, databases] = await Promise.all([or(client.decks()), or(client.boards()), or(client.diagrams()), or(client.tagSchemas())]);
  return { decks, boards, diagrams, databases };
}

async function citesOf(client: VaultClient): Promise<CiteName> {
  // Without a bibliography a citation reads as its key.
  const book = await client.bibliography().catch(() => null);
  const byKey = new Map((book ? [...book.external.flatMap((file) => file.entries), ...book.managed.entries] : []).map((entry) => [entry.key.toLowerCase(), entry]));
  return (key) => {
    const entry = byKey.get(key.toLowerCase());
    if (!entry) return null;
    const work = workOf(entry);
    return { who: shortAuthors(work) || work.title || key, year: work.year ?? "", title: work.title ?? key };
  };
}

async function commentsOf(client: VaultClient, path: string): Promise<ExportComment[]> {
  // Comments that cannot be read do not keep the page from coming out.
  const all = await client.comments(path).catch(() => []);
  return all
    .filter((c) => !c.resolved)
    .map((c) => ({ author: c.author === "you" ? "" : c.author.replace(/^agent:/, ""), created: c.created, text: c.text, section: c.anchor.section, quote: c.anchor.quote ?? "" }));
}

/** The pages of a project in reading order, each with how deep it sits: its home first, sub-pages after their parent. */
export function readingOrder(notes: readonly NoteMeta[], project: NoteMeta): { note: NoteMeta; depth: number }[] {
  const out = [{ note: project, depth: 0 }];
  const seen = new Set([project.path]);
  const add = (note: NoteMeta, depth: number): void => {
    if (seen.has(note.path)) return;
    seen.add(note.path);
    out.push({ note, depth });
    for (const child of childrenOf(notes, note)) add(child, depth + 1);
  };
  const all = projectNotes(notes, project);
  const inside = new Set(all.map((n) => n.id).filter(Boolean));
  for (const note of all) if (!note.parent || note.parent === project.id || !inside.has(note.parent)) add(note, 1);
  for (const note of all) add(note, 1);
  return out;
}

export async function collectPages(client: VaultClient, notes: readonly NoteMeta[], list: readonly { path: string; depth: number }[], title: string, options: CollectOptions): Promise<ExportSet> {
  const { signal, progress } = options;
  const [files, cite] = await Promise.all([filesOf(client), citesOf(client)]);
  const assets = new Assets((path) => client.readAsset(path));
  const missed = new Set<string>();
  const docs: ExportDoc[] = [];
  const doing = list.length === 1 ? "Reading the page" : "Reading the pages";
  progress?.({ doing, done: 0, total: list.length });
  for (const { path, depth } of list) {
    signal?.throwIfAborted();
    const read = await client.read(path);
    const { prefix, body } = splitFrontmatter(read.text);
    const note = read.meta;
    const ctx: StillContext = { client, notes, from: path, theme: options.theme, today: isoDay(options.now ?? new Date()), signal };
    const page = await expandPage(readPage(body, resolverFor(note, notes, files, cite)), {
      ctx,
      assets,
      section: sectionOf,
      missed: (words) => void missed.add(words),
      note: async (at) => {
        const meta = noteAt(notes, at);
        // A page that is gone meanwhile is named by its link.
        const file = meta ? await client.read(at).catch(() => null) : null;
        if (!meta || !file) return null;
        const parts = splitFrontmatter(file.text);
        const smart = meta.id && readLayout(parts.prefix).layout === "smart" ? { smart: { path: at, id: meta.id } } : {};
        return { body: parts.body, resolver: resolverFor(meta, notes, files, cite), ...smart };
      },
    });
    // A smart page's text is only its notes: what its view shows goes around them.
    if (note.id && readLayout(prefix).layout === "smart") {
      const view = await (await import("../stills/smart")).viewOf(path, ctx);
      page.blocks = [...view.before, ...page.blocks, ...view.after];
      page.math ||= view.after.some((block) => block.type === "math");
    }
    docs.push({
      path,
      title: titleOf(note),
      icon: iconOf(note),
      lang: languageOf(prefix) ?? options.lang ?? null,
      depth,
      facts: options.facts ? factsOf(note) : [],
      page,
      comments: options.comments ? await commentsOf(client, path) : [],
    });
    progress?.({ doing, done: docs.length, total: list.length });
  }
  for (const name of assets.untold) missed.add(`The picture “${name}” could not be read to its end, so it may still say where and when it was taken.`);
  return { title, lang: docs[0]?.lang ?? null, docs, assets: assets.found, missed: [...missed] };
}
