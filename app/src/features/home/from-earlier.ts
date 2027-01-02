// What Home's "From earlier" brings back: one page, journal day or highlight a
// day. First those of this day in past years, then pages and highlights left
// alone for a month. The choice comes from the day alone, so it is the same
// all day and another one tomorrow. Everything here is pure.

import { addDays, dayOf, daysBetween, isDay, isoDay, isRealDate } from "../../lib/dates";
import { isDoneIn } from "../../lib/done";
import type { NoteMeta } from "../../lib/vault/types";
import { dayOfNote } from "../journal/feed";
import { projectHome } from "../projects/home";
import { saysHome } from "../workspace/home-page";
import { isArchived } from "../workspace/project-order";
import { treeOf } from "../workspace/tree";

/** How long a page must have been left alone to come back. */
export const LEFT_ALONE_DAYS = 30;
/** How long one that was shown stays away. */
export const REST_DAYS = 14;
/** How many wait behind "Another". */
export const HELD = 20;
/** Fewer words than this and others go first. */
const SOME_WORDS = 15;

/** What is held for a day, and what the next day has to know of it. */
export interface Earlier {
  day: string;
  /** The day's choices in order, each by its id or its path. */
  keys: string[];
  /** The one shown. */
  at: string | null;
  /** The day each was last shown. */
  shown: Record<string, string>;
  /** The pages opened lately as they were when the day was chosen, newest first. */
  recent: string[];
}

/** An id outlives a rename or a move. */
export const keyOf = (note: NoteMeta): string => note.id ?? note.path;

function noteOf(notes: readonly NoteMeta[], key: string): NoteMeta | undefined {
  const { byId, byPath } = treeOf(notes);
  return byId.get(key) ?? byPath.get(key);
}

/** Whether a note may come back at all: written in, not finished, and not
 * a template, a chat, the home of a project, Home or part of an archived project. */
export function comesBack(notes: readonly NoteMeta[], note: NoteMeta): boolean {
  if (note.kind === "template" || note.kind === "chat" || (note.kind === "project" && projectHome(note.props).shown) || note.path.startsWith("templates/") || saysHome(note)) return false;
  if (note.words === 0 && !note.excerpt.trim()) return false;
  if (note.tags.some((t) => t.toLowerCase() === "task") && isDoneIn(note.props)) return false;
  const project = note.project ? treeOf(notes).projectNote.get(note.project) : undefined;
  return !project || !isArchived(project);
}

/** The day a note is from: a journal page's day, else the day it was made. */
export const dayFromNote = (note: NoteMeta): string | null => (note.kind === "journal" ? dayOfNote(note) : null) ?? dayOf(note.created);

/** How many years ago today `day` was; null when today is not its day. 29
 * February counts on the 28th in a year without one. */
export function yearsAgo(day: string, today: string): number | null {
  const years = Number(today.slice(0, 4)) - Number(day.slice(0, 4));
  if (years < 1) return null;
  const falls = day.slice(5) === "02-29" && !isRealDate(Number(today.slice(0, 4)), 2, 29) ? "02-28" : day.slice(5);
  return falls === today.slice(5) ? years : null;
}

/** The day a note was last worked on: as it says itself, else its file's time. */
const lastDay = (note: NoteMeta): string => dayOf(note.updated) ?? isoDay(new Date(note.modified));

/** The paths opened since the list read `before`. Opening moves a page to
 * the front, so what was not opened keeps its order at the end. The first is
 * counted always: opening it again changes nothing in the list. */
export function openedSince(recent: readonly string[], before: readonly string[]): Set<string> {
  let end = recent.length;
  let place = before.length;
  while (end > 1) {
    const at = before.indexOf(recent[end - 1]!);
    if (at < 0 || at >= place) break;
    place = at;
    end--;
  }
  return new Set(recent.slice(0, end));
}

/** A number from the text, spread well: the order of a day (FNV-1a with a last stir). */
function mixed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

interface Candidate {
  key: string;
  years: number | null;
  thin: boolean;
  mix: number;
}

/** This day of past years first; then those with something to read; then the nearest year; then as the day has it. */
const inOrder = (a: Candidate, b: Candidate): number =>
  Number(a.years === null) - Number(b.years === null) || Number(a.thin) - Number(b.thin) || (a.years ?? 0) - (b.years ?? 0) || a.mix - b.mix || (a.key < b.key ? -1 : 1);

/** Chooses for `today`. `last` is what an earlier day held: what it showed lately rests, and what was opened since is no news. */
export function chooseFor(today: string, notes: readonly NoteMeta[], recent: readonly string[], last: Earlier | null): Earlier {
  const opened = openedSince(recent, last?.recent ?? []);
  const shown = Object.fromEntries(Object.entries(last?.shown ?? {}).filter(([, day]) => Math.abs(daysBetween(day, today)) < REST_DAYS));
  const cutoff = addDays(today, -LEFT_ALONE_DAYS);
  const found: Candidate[] = [];
  for (const note of notes) {
    const key = keyOf(note);
    if (key in shown || opened.has(note.path) || !comesBack(notes, note)) continue;
    const day = dayFromNote(note);
    const years = day ? yearsAgo(day, today) : null;
    if (years === null && (note.kind === "journal" || lastDay(note) > cutoff)) continue;
    // A highlight is short by nature.
    found.push({ key, years, thin: note.kind !== "highlight" && note.words < SOME_WORDS, mix: mixed(`${today} ${key}`) });
  }
  const keys = found.sort(inOrder).slice(0, HELD).map((c) => c.key);
  return shownNow({ day: today, keys, at: null, shown, recent: [...recent] }, keys[0] ?? null);
}

/** `held` with `key` as the one shown. */
export const shownNow = (held: Earlier, key: string | null): Earlier => ({ ...held, at: key, shown: key ? { ...held.shown, [key]: held.day } : held.shown });

/** The note at `key`, while it is there and may still come back. */
function standing(key: string, notes: readonly NoteMeta[]): NoteMeta | null {
  const note = noteOf(notes, key);
  return note && comesBack(notes, note) ? note : null;
}

/** The next choice after the one shown, round to the first again, without
 * those opened meanwhile; null when there is no other. */
export function another(held: Earlier, notes: readonly NoteMeta[], recent: readonly string[]): NoteMeta | null {
  const opened = openedSince(recent, held.recent);
  const from = held.at ? held.keys.indexOf(held.at) : -1;
  for (let i = 1; i <= held.keys.length; i++) {
    const key = held.keys[(from + i) % held.keys.length]!;
    if (key === held.at) continue;
    const note = standing(key, notes);
    if (note && !opened.has(note.path)) return note;
  }
  return null;
}

/** The one to show: the day's, or the next when that went to the trash. */
export function current(held: Earlier, notes: readonly NoteMeta[], recent: readonly string[]): NoteMeta | null {
  return (held.at && standing(held.at, notes)) || another(held, notes, recent);
}

/** Takes only what is sound of what was stored. */
export function readEarlier(raw: unknown): Earlier | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { day, keys, at, shown, recent } = raw as Record<string, unknown>;
  const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
  if (typeof day !== "string" || !isDay(day)) return null;
  const days = typeof shown === "object" && shown !== null ? Object.entries(shown).filter((e): e is [string, string] => typeof e[1] === "string" && isDay(e[1])) : [];
  return { day, keys: texts(keys), at: typeof at === "string" ? at : null, shown: Object.fromEntries(days), recent: texts(recent) };
}
