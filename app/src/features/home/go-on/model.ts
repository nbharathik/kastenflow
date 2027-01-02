// What Home's "Go on with" shows: the things last worked on in this vault,
// each with the place it was left at. Pure.

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta, SourceInfo } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { isHomePath } from "../../workspace/home-page";
import { iconOf, titleOf } from "../../workspace/names";
import { noteAt } from "../../workspace/tree";
import type { Worked } from "../../workspace/worked";

/** Cards at most, with those behind "3 more". */
export const MOST_CARDS = 6;
/** Longer ago than this it is no longer something to go on with. */
export const FRESH_MS = 45 * 86_400_000;

export type GoOnKind = "page" | "deck" | "board" | "pdf" | "diagram";

/** A card, all of it plain values: it is kept and drawn at once the next time (lib/kept-list.ts). */
export interface GoOnCard {
  path: string;
  kind: GoOnKind;
  title: string;
  icon: string;
  /** Where in it: "Methods", "Slide 4 of 12", "Page 8 of 30". */
  where: string | null;
  /** When it was worked on; null for what was only opened, before anything was known. */
  at: number | null;
  pinned: boolean;
  /** The file as it was then, for its picture. */
  modified: number;
  /** For a deck: which slide, from 0. */
  slide?: number;
  slides?: number;
}

export interface GoOnSources {
  notes: readonly NoteMeta[];
  boards: readonly BoardInfo[];
  decks: readonly DeckInfo[];
  diagrams: readonly DiagramInfo[];
  /** Null while the PDFs are not read yet. */
  pdfs: readonly SourceInfo[] | null;
  slideOf(deck: string): number | null;
  pageOf(pdf: string): { page: number; pages: number } | null;
}

export const kindOf = (path: string): GoOnKind => (path.endsWith(".deck") ? "deck" : path.endsWith(".canvas") ? "board" : path.endsWith(".pdf") ? "pdf" : path.endsWith(".drawio") ? "diagram" : "page");

/** The card of one thing; null when the vault has it no longer, and for Home itself. */
export function cardOf(one: Pick<Worked, "path" | "place" | "pinned"> & { at: number | null }, from: GoOnSources): GoOnCard | null {
  const { path, at } = one;
  const base = { path, at, pinned: one.pinned === true, where: null };
  const kind = kindOf(path);
  if (kind === "deck") {
    const deck = from.decks.find((d) => d.path === path);
    if (!deck) return null;
    const slide = Math.min(from.slideOf(path) ?? 0, Math.max(0, deck.slides - 1));
    return { ...base, kind, title: deck.title || "Untitled", icon: lineIcon("present"), where: deck.slides > 0 ? `Slide ${slide + 1} of ${deck.slides}` : null, modified: deck.modified, slide, slides: deck.slides };
  }
  if (kind === "board" || kind === "diagram") {
    const of = (kind === "board" ? from.boards : from.diagrams).find((b) => b.path === path);
    return of ? { ...base, kind, title: of.title || "Untitled", icon: lineIcon(kind), modified: of.modified } : null;
  }
  if (kind === "pdf") {
    const pdf = from.pdfs?.find((s) => s.path === path);
    if (from.pdfs !== null && !pdf) return null;
    const spot = from.pageOf(path);
    const title = pdf?.title ?? path.slice(path.lastIndexOf("/") + 1).replace(/\.pdf$/i, "");
    return { ...base, kind, title, icon: lineIcon("book"), where: spot ? `Page ${spot.page}${spot.pages ? ` of ${spot.pages}` : ""}` : null, modified: at ?? 0 };
  }
  const note = noteAt(from.notes, path);
  if (!note || note.kind === "template" || note.kind === "chat" || isHomePath(from.notes, path)) return null;
  const heading = one.place?.heading ?? null;
  return { ...base, kind, title: titleOf(note), icon: iconOf(note), where: heading, modified: note.modified };
}

/** The cards: the pinned ones first, then what was worked on last. `opened` stands in until this vault knows of any work. */
export function goOnCards(list: readonly Worked[], opened: readonly string[], from: GoOnSources, now: number): GoOnCard[] {
  const live = list.filter((one) => one.pinned || (one.aside === undefined && now - one.at < FRESH_MS));
  const work = list.length > 0 ? [...live.filter((one) => one.pinned), ...live.filter((one) => !one.pinned)] : opened.slice(0, MOST_CARDS).map((path) => ({ path, at: null }));
  const cards: GoOnCard[] = [];
  for (const one of work) {
    if (cards.length === MOST_CARDS) break;
    const card = cardOf(one, from);
    if (card) cards.push(card);
  }
  return cards;
}

/** What a page says comes next in it: the last line that begins with "Next:". */
export function nextLine(body: string): string | null {
  const found = [...body.matchAll(/^[ \t>]*(?:[-*+][ \t]+)?(?:\[ \][ \t]+)?(?:\*\*|__)?next(?:\*\*|__)?:(?:\*\*|__)?[ \t]+(\S.*)$/gim)].at(-1)?.[1];
  return found?.trim() || null;
}

/** A card as it was kept, or null when it is not one. */
export function readCard(value: unknown): GoOnCard | null {
  if (typeof value !== "object" || value === null) return null;
  const { path, kind, title, icon, where, at, pinned, modified, slide, slides } = value as Record<string, unknown>;
  if (typeof path !== "string" || typeof title !== "string" || typeof icon !== "string" || typeof modified !== "number" || kind !== kindOf(path)) return null;
  return {
    path,
    kind: kindOf(path),
    title,
    icon,
    where: typeof where === "string" ? where : null,
    at: typeof at === "number" ? at : null,
    pinned: pinned === true,
    modified,
    ...(typeof slide === "number" ? { slide } : {}),
    ...(typeof slides === "number" ? { slides } : {}),
  };
}
