// Picks the pages the scenarios open. The notes list carries each page's word
// count, so nothing is read to choose.

import { useWorkspace } from "../../features/workspace/store";

export interface PagePick {
  short: string;
  medium: string;
  long: string;
}

export interface BenchOpts {
  /** Overrides the pick: short, medium, long (or fewer, repeated). */
  paths?: string[];
  runs?: number;
}

/** Ordinary pages (not journal days, templates or projects), smallest first. */
export function pagesBySize(): { path: string; words: number }[] {
  return useWorkspace
    .getState()
    .notes.filter((n) => n.kind === "page" && !n.path.startsWith("journal/") && n.words > 0)
    .map((n) => ({ path: n.path, words: n.words }))
    .sort((a, b) => a.words - b.words);
}

export function pickPages(opts: BenchOpts = {}): PagePick {
  if (opts.paths && opts.paths.length > 0) {
    const p = opts.paths;
    const first = p[0] ?? "";
    return { short: first, medium: p[1] ?? first, long: p[2] ?? p[p.length - 1] ?? first };
  }
  const sorted = pagesBySize();
  const at = (i: number) => sorted[i]?.path ?? "";
  if (sorted.length === 0) throw new Error("No pages with text to open: connect a vault or use ?big=10000");
  return { short: at(0), medium: at(Math.floor(sorted.length / 2)), long: at(sorted.length - 1) };
}

/** One page other than those in `avoid`. */
export function otherPage(avoid: readonly string[]): string {
  return otherPages(1, avoid)[0] ?? "";
}

/** `count` distinct pages other than the ones in `avoid`, spread across the size range. */
export function otherPages(count: number, avoid: readonly string[] = []): string[] {
  const pool = pagesBySize().filter((p) => !avoid.includes(p.path));
  if (pool.length < count) throw new Error(`Need ${count} more pages, found ${pool.length}`);
  const step = pool.length / count;
  return Array.from({ length: count }, (_, i) => pool[Math.floor(i * step)]?.path ?? "");
}
