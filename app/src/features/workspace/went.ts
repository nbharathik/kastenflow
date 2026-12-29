// Where pages and files that were renamed or moved a moment ago are now, so that
// a list can keep its keys on their rows. It imports nothing: the store tells it.

/** Where pages and files went a moment ago, and until when that is asked for: later another may have the old path. */
const went = new Map<string, { to: string; until: number }>();
const WENT_MS = 3000;

/** Where the page or file that was at `path` a moment ago is now. */
export function wentTo(path: string): string | null {
  const now = performance.now();
  for (const [from, { until }] of went) if (until < now) went.delete(from);
  let at = path;
  // Renamed and moved in one go: the last of them.
  for (let step = went.get(at), i = 0; step && i < 5; step = went.get(at), i++) at = step.to;
  return at === path ? null : at;
}

/** Remembers it, for the keys to stay on the row of what was renamed or moved. */
export function rowsWent(moves: ReadonlyMap<string, string>): void {
  for (const [from, to] of moves) {
    went.delete(to);
    if (from !== to) went.set(from, { to, until: performance.now() + WENT_MS });
  }
}
