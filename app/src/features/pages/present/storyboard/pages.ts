// A talk from several pages: the slides each page would make, with a tick for each, joined into one storyboard. Each entry keeps the page it came
// from, so every slide stays in step with its own page. Plain data; the dialog (PagesDialog.tsx) reads the pages and draws this.

import type { StoryEntry } from "@kasten-slides/wasm";

import type { NoteMeta } from "../../../../lib/vault/types";
import { titleOf } from "../../../workspace/names";
import { rowsUnder } from "../../../workspace/tree";

/** Beyond this many slides a talk is long, and the dialog says so. */
export const MANY_SLIDES = 30;

/** A page as it was read, and the slides it would make. */
export interface PageDraft {
  path: string;
  id?: string | null;
  title: string;
  entries: StoryEntry[];
}

/** The pages of a project in the order of the sidebar, sub-pages after the page they are under; the project's own page first. */
export function pagesOf(notes: readonly NoteMeta[], project: NoteMeta): NoteMeta[] {
  const out: NoteMeta[] = [project];
  const seen = new Set([project.path]);
  const walk = (note: NoteMeta) => {
    for (const child of rowsUnder(notes, note)) {
      if (seen.has(child.path)) continue;
      seen.add(child.path);
      out.push(child);
      walk(child);
    }
  };
  walk(project);
  return out;
}

/** Names the section `n` of the page at `path` in the ticks. */
export const sectionId = (path: string, n: number): string => `${n}:${path}`;

/** Whether an entry is only what a page says before its first heading, in prose: its words then stand on the slide that opens the page. */
const isOpening = (entry: StoryEntry | undefined, title: string): entry is StoryEntry => entry !== undefined && entry.title === title && entry.evidence.length === 0 && entry.sources.length > 0 && !entry.sources[0]?.section;

/**
 * The slides of a page that is one of several, after a slide that names it. (The agents' tool does the same: `opened` in
 * `decks/from_note/storyboard.rs`.)
 */
export function openedBy(page: PageDraft, entries: readonly StoryEntry[]): StoryEntry[] {
  const [first, ...rest] = entries;
  if (isOpening(first, page.title)) return [{ ...first, layout: "section" }, ...rest];
  return [{ title: page.title, evidence: [], layout: "section", media: false, sources: [{ page: page.path, ...(page.id ? { id: page.id } : {}), title: page.title, markdown: "" }] }, ...entries];
}

/** One storyboard of the pages, in their order, without the sections in `off`. A page with none left has no slide of its own either. */
export function joinPages(pages: readonly PageDraft[], off: ReadonlySet<string>): StoryEntry[] {
  return pages.flatMap((page) => {
    const kept = page.entries.filter((_, n) => !off.has(sectionId(page.path, n)));
    return kept.length === 0 ? [] : openedBy(page, kept);
  });
}

/** What the page `note` is called in the talk. */
export const draftOf = (note: NoteMeta, entries: StoryEntry[]): PageDraft => ({ path: note.path, id: note.id, title: titleOf(note), entries });
