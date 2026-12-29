// One list of highlights for the Highlights view, whatever they were made on:
// a passage of a PDF (its parts on several pages are one) or words of a page
// kept from the web. What the view filters, groups and sorts is worked out
// here, with nothing drawn.

import type { PageHighlights, TextHighlight } from "../../../lib/vault/annotation-types";
import type { Highlight, HighlightColor, NoteMeta, SourceInfo } from "../../../lib/vault/types";
import { colorOf } from "../colors";
import { partsOf, rootOf } from "../store";

export type PlaceKind = "pdf" | "page";

interface MarkBase {
  /** Unique in the view: where it is, and its id there. */
  id: string;
  /** The PDF or the page it is on. */
  path: string;
  title: string;
  text: string;
  comment: string | null;
  color: HighlightColor;
  created: string;
  /** The path of its card, while that note exists. */
  card: string | null;
  /** The tags of its card and, on a saved page, of the page. */
  tags: readonly string[];
}

export type Mark = MarkBase & ({ kind: "pdf"; highlight: Highlight; page: number; lastPage: number } | { kind: "page"; highlight: TextHighlight });

/** A PDF or a saved page with its highlights. */
export interface MarkPlace {
  path: string;
  kind: PlaceKind;
  title: string;
  /** Why its highlights file cannot be read. */
  problem: string | null;
  /** The projects it belongs to: a page's own, and for a PDF those its cards are filed in. */
  projects: readonly string[];
  marks: readonly Mark[];
  source?: SourceInfo;
}

export const markId = (path: string, id: string): string => `${path}#${id}`;

const tagsOf = (...notes: (NoteMeta | undefined)[]): string[] => [...new Set(notes.flatMap((n) => n?.tags ?? []))];
const projectsOf = (notes: readonly (NoteMeta | undefined)[]): string[] => [...new Set(notes.flatMap((n) => n?.project ?? []))];

/** Each highlight as the person made it: the first part of one that runs over several pages, with the words of all of them. */
export const wholeHighlights = (list: readonly Highlight[]): Highlight[] => list.filter((h) => rootOf(h) === h.id).map((h) => (h.group ? { ...h, text: partsOf(list, h.id).map((p) => p.text).join(" ") } : h));

/** A PDF's highlights as the reader meets them: by page, then from the top down. */
export function inReadingOrder(list: readonly Highlight[]): Highlight[] {
  const top = (h: Highlight) => Math.max(...h.rects.map((r) => Math.max(r[1], r[3])), 0);
  return [...list].sort((a, b) => a.page - b.page || top(b) - top(a));
}

function pdfPlace(source: SourceInfo, highlights: readonly Highlight[], problem: string | undefined, byPath: ReadonlyMap<string, NoteMeta>): MarkPlace {
  const marks = inReadingOrder(wholeHighlights(highlights)).map(
    (h): Mark => ({
      id: markId(source.path, h.id),
      kind: "pdf",
      path: source.path,
      title: source.title,
      text: h.text,
      comment: h.comment,
      color: colorOf(h.color),
      created: h.created ?? "",
      card: h.card,
      tags: tagsOf(h.card ? byPath.get(h.card) : undefined),
      highlight: h,
      page: h.page,
      lastPage: h.group ? Math.max(...partsOf(highlights, h.id).map((p) => p.page)) : h.page,
    }),
  );
  return { path: source.path, kind: "pdf", title: source.title, problem: problem ?? null, projects: projectsOf(marks.map((m) => (m.card ? byPath.get(m.card) : undefined))), marks, source };
}

function pagePlace(page: PageHighlights, byPath: ReadonlyMap<string, NoteMeta>): MarkPlace {
  const note = byPath.get(page.path);
  const title = note?.title || page.title;
  const marks = page.highlights.map(
    (h): Mark => ({
      id: markId(page.path, h.id),
      kind: "page",
      path: page.path,
      title,
      text: h.anchor.quote,
      comment: h.comment,
      color: colorOf(h.color),
      created: h.created ?? "",
      card: h.card ?? null,
      tags: tagsOf(h.card ? byPath.get(h.card) : undefined, note),
      highlight: h,
    }),
  );
  return { path: page.path, kind: "page", title, problem: page.problem, projects: projectsOf([note]), marks };
}

interface Read {
  list: readonly SourceInfo[] | null;
  highlights: Readonly<Record<string, readonly Highlight[]>>;
  problems: Readonly<Record<string, string>>;
  pages: readonly PageHighlights[] | null;
}

/** Every PDF, and every saved page with highlights, by title. */
export function placesOf({ list, highlights, problems, pages }: Read, notes: readonly NoteMeta[]): MarkPlace[] {
  const byPath = new Map(notes.map((n) => [n.path, n]));
  return [...(list ?? []).map((s) => pdfPlace(s, highlights[s.path] ?? [], problems[s.path], byPath)), ...(pages ?? []).map((p) => pagePlace(p, byPath))].sort((a, b) => a.title.localeCompare(b.title));
}

export interface MarkFilters {
  words: string;
  colors: readonly HighlightColor[];
  kind: PlaceKind | null;
  /** The path of a PDF or page. */
  place: string | null;
  /** A project's folder. */
  project: string | null;
  tag: string | null;
  uncarded: boolean;
}

export const NO_FILTERS: MarkFilters = { words: "", colors: [], kind: null, place: null, project: null, tag: null, uncarded: false };

export const isFiltering = (f: MarkFilters): boolean => f.words.trim() !== "" || f.colors.length > 0 || f.kind !== null || f.place !== null || f.project !== null || f.tag !== null || f.uncarded;

/** The places the filters leave, each with the highlights they leave. A place that is left out whole is not there. */
export function filterPlaces(places: readonly MarkPlace[], f: MarkFilters): MarkPlace[] {
  if (!isFiltering(f)) return [...places];
  const words = f.words.toLowerCase().split(/\s+/).filter(Boolean);
  const tag = f.tag?.toLowerCase();
  const keep = (m: Mark) => {
    if (f.colors.length > 0 && !f.colors.includes(m.color)) return false;
    if (f.uncarded && m.card) return false;
    if (tag && !m.tags.some((t) => t.toLowerCase() === tag)) return false;
    const said = `${m.text} ${m.comment ?? ""}`.toLowerCase();
    return words.every((w) => said.includes(w));
  };
  return places.flatMap((place) => {
    if ((f.kind && place.kind !== f.kind) || (f.place && place.path !== f.place) || (f.project && !place.projects.includes(f.project))) return [];
    const marks = place.marks.filter(keep);
    return marks.length > 0 ? [{ ...place, marks }] : [];
  });
}

/** All highlights, the newest first. */
export const newestFirst = (places: readonly MarkPlace[]): Mark[] => places.flatMap((p) => p.marks).sort((a, b) => b.created.localeCompare(a.created));

/** "Page 3", or "Pages 3 to 4" for a passage that runs on. */
export const pageWords = (m: Mark): string | null => (m.kind === "page" ? null : m.lastPage > m.page ? `Pages ${m.page} to ${m.lastPage}` : `Page ${m.page}`);
