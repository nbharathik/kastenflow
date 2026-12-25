// What the page of all projects showed last time, for its first frame: in
// this window's memory, and small enough on this computer for the next start.
// Never more than a look back: what the vault says replaces all of it.

import type { TaskItem } from "../../tasks/model";
import { needOf, RECENT, type ProjectItem } from "./item";

const KEY = "kasten.projects-page";
/** The most kept for one vault, in characters. */
export const MOST = 250_000;
/** Vaults remembered. */
const VAULTS = 3;
/** Written once things have been quiet for so long. */
const WAIT_MS = 1000;

const shown = new Map<string, readonly ProjectItem[]>();

/** A step as words to read: what it stands on is found again when the vault is read. */
const bare = ({ note: _note, line: _line, ...step }: TaskItem): TaskItem => step;
const slim = (item: ProjectItem): ProjectItem => {
  const steps = item.next ? [bare(item.next)] : [];
  return { ...item, note: null, steps, next: steps[0] ?? null, recent: item.recent.slice(0, RECENT) };
};

type Stored = Record<string, { at: number; items: ProjectItem[] }>;

function stored(): Stored {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Stored) : {};
  } catch {
    return {};
  }
}

const sound = (item: unknown): item is ProjectItem => {
  const it = item as Partial<ProjectItem> | null;
  return typeof it === "object" && it !== null && typeof it.folder === "string" && typeof it.title === "string" && typeof it.s?.path === "string" && Array.isArray(it.steps) && Array.isArray(it.recent) && Array.isArray(it.tags);
};

/** What was shown for this vault, with the days counted from today; null when nothing is known. */
export function keptItems(vault: string, today: string, now: number): ProjectItem[] | null {
  if (!vault) return null;
  const items = shown.get(vault) ?? stored()[vault]?.items;
  if (!Array.isArray(items) || items.length === 0 || !items.every(sound)) return null;
  try {
    return items.map((item) => ({ ...item, need: needOf(item, today, now) }));
  } catch {
    return null;
  }
}

/** As many of them as fit, the first ones first. */
export function fitting(items: readonly ProjectItem[], most = MOST): ProjectItem[] {
  const out: ProjectItem[] = [];
  let room = most;
  for (const item of items) {
    const small = slim(item);
    room -= JSON.stringify(small).length + 1;
    if (room < 0) break;
    out.push(small);
  }
  return out;
}

let timer: ReturnType<typeof setTimeout> | null = null;

export function keepItems(vault: string, items: readonly ProjectItem[]): void {
  if (!vault) return;
  shown.set(vault, items);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const fit = fitting(items);
    const others = Object.entries(stored())
      .filter(([name]) => name !== vault)
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, VAULTS - 1);
    try {
      // A list that did not fit whole is not kept: half of it would look as if projects were gone.
      const mine: [string, Stored[string]][] = fit.length === items.length && items.length > 0 ? [[vault, { at: Date.now(), items: fit }]] : [];
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...mine, ...others])));
    } catch {
      // It lasts until the window closes.
    }
  }, WAIT_MS);
}

/** For tests: as after a new start. */
export function forgetShown(): void {
  shown.clear();
  if (timer) clearTimeout(timer);
  timer = null;
}
