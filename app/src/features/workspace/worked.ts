// What was worked on: written in, or read for a minute, in this window. Home's
// "Go on with" and its week are made of this. A page that an agent, a sync or
// another computer changed is not in it, nor one only looked at. For each
// vault its own, in this browser's storage beside the window's record: a
// convenience. Of what was written it holds one line for each page, the one
// the person stopped at.

import { create } from "zustand";

import { isoDay } from "../../lib/dates";
import { whenIdle } from "../../lib/idle";
import { readSaved } from "./saved";
import { openRecord } from "./vault-window";

/** Where a page was left: what `PageView` says, less the focus. */
export interface WorkedPlace {
  caret: number | null;
  scroll: number;
  into?: number;
  heading?: string | null;
  /** The words of the line the caret was in, or the last one before it. */
  line?: string | null;
}

export interface Worked {
  path: string;
  /** When it was last worked on, in milliseconds. */
  at: number;
  by: "wrote" | "read";
  /** The days it was worked on, the newest first. */
  days: string[];
  /** For a page; the others keep their own place (a slide, a page of a PDF, a corner of a board). */
  place?: WorkedPlace;
  /** Set aside on Home at this moment: it comes back once it is worked on again. */
  aside?: number;
  pinned?: true;
}

/** Things remembered, and days for each. */
export const MOST = 150;
export const MOST_DAYS = 60;

const KEY = "kasten.worked:";

interface WorkedState {
  /** The newest first. */
  list: readonly Worked[];
  /** The record the list is of. */
  of: string | null;
}

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

function readPlace(value: unknown): WorkedPlace | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { caret, scroll, into, heading, line } = value as Record<string, unknown>;
  return { caret: num(caret) ? caret : null, scroll: num(scroll) ? scroll : 0, ...(num(into) ? { into } : {}), heading: text(heading), line: text(line) };
}

/** What is sound of one thing as it was stored. */
export function readWorked(value: unknown): Worked | null {
  if (typeof value !== "object" || value === null) return null;
  const { path, at, by, days, place, aside, pinned } = value as Record<string, unknown>;
  if (typeof path !== "string" || !num(at)) return null;
  const spot = readPlace(place);
  return {
    path,
    at,
    by: by === "read" ? "read" : "wrote",
    days: Array.isArray(days) ? days.filter((d): d is string => typeof d === "string") : [],
    ...(spot ? { place: spot } : {}),
    ...(num(aside) ? { aside } : {}),
    ...(pinned === true ? { pinned } : {}),
  };
}

const load = (of: string | null): Worked[] => {
  const saved = of === null ? null : (readSaved(KEY + of) as { list?: unknown } | null);
  return Array.isArray(saved?.list) ? saved.list.flatMap((one) => readWorked(one) ?? []) : [];
};

export const useWorked = create<WorkedState>()(() => ({ list: [], of: null }));

/** The list of the vault that is open, read once for each. */
export function worked(): readonly Worked[] {
  const now = openRecord();
  const { list, of } = useWorked.getState();
  if (now === of) return list;
  write();
  const next = load(now);
  useWorked.setState({ list: next, of: now });
  return next;
}

let dropWait: (() => void) | null = null;

/** Writes the list down now, if something of it waits. */
function write(): void {
  if (!dropWait) return;
  dropWait();
  dropWait = null;
  const { list, of } = useWorked.getState();
  if (of === null) return;
  try {
    localStorage.setItem(KEY + of, JSON.stringify({ list }));
  } catch {
    // Storage is full or off: it is known until the window closes.
  }
}

if (typeof window !== "undefined") window.addEventListener("pagehide", write);

function put(list: readonly Worked[]): void {
  useWorked.setState({ list });
  dropWait ??= whenIdle(write);
}

/** `list` with `path` worked on at `at`, in front. Pinned things are never the ones that make room. */
export function withWork(list: readonly Worked[], path: string, by: Worked["by"], at: number, place?: WorkedPlace): Worked[] {
  const had = list.find((one) => one.path === path);
  const day = isoDay(new Date(at));
  const days = had?.days[0] === day ? had.days : [day, ...(had?.days ?? []).filter((d) => d !== day)].slice(0, MOST_DAYS);
  // Written in today and then read: it stays something written in.
  const wrote = by === "wrote" || (had?.by === "wrote" && had.days[0] === day);
  const spot = place ?? had?.place;
  const one: Worked = { path, at, by: wrote ? "wrote" : "read", days, ...(spot ? { place: spot } : {}), ...(had?.pinned ? { pinned: true as const } : {}) };
  const rest = list.filter((other) => other.path !== path);
  let room = MOST - 1 - rest.filter((other) => other.pinned).length;
  return [one, ...rest.filter((other) => other.pinned || room-- > 0)];
}

/** Notes that `path` was worked on now. */
export function workedOn(path: string, by: Worked["by"], place?: WorkedPlace, at = Date.now()): void {
  put(withWork(worked(), path, by, at, place));
}

const change = (path: string, make: (one: Worked) => Worked): void => {
  const list = worked();
  if (list.some((one) => one.path === path)) put(list.map((one) => (one.path === path ? make(one) : one)));
};

/** Where the page at `path` was left, when it is one that was worked on. */
export const keepPlaceOf = (path: string, place: WorkedPlace): void => change(path, (one) => ({ ...one, place }));

/** Sets `path` aside until it is worked on again; with false it is back where it was. */
export const setAside = (path: string, aside: boolean): void =>
  change(path, ({ aside: _, ...one }) => (aside ? { ...one, aside: Date.now() } : one));

export function setWorkPinned(path: string, pinned: boolean): void {
  // Something never worked on can be pinned as well: from then on it is known.
  if (pinned && !worked().some((one) => one.path === path)) workedOn(path, "read");
  change(path, ({ pinned: _, ...one }) => (pinned ? { ...one, pinned: true } : one));
}

/** Follows things that moved, by path. */
export function followWorked(moves: ReadonlyMap<string, string>): void {
  const list = worked();
  if (!list.some((one) => moves.has(one.path))) return;
  const moved = list.map((one) => (moves.has(one.path) ? { ...one, path: moves.get(one.path)! } : one));
  put(moved.filter((one, i) => moved.findIndex((other) => other.path === one.path) === i));
}

/** What was worked on on `day`, the last one first. */
export const workOf = (list: readonly Worked[], day: string): Worked[] => list.filter((one) => one.days.includes(day));

/** For tests: nothing is known, of any vault. */
export function forgetWorked(): void {
  dropWait?.();
  dropWait = null;
  useWorked.setState({ list: [], of: null });
}
