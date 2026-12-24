// Aligns the top-level nodes an editor was loaded with against the nodes it
// holds now, so unchanged blocks can be written back byte for byte.

/** Past this many pairs the changed middle is split at the items that did not change before any table is filled. */
const SPLIT_CELLS = 10_000;
/** Past this size the table costs too much memory. */
const MAX_TABLE_CELLS = 4_000_000;

type Eq<T> = (a: T, b: T) => boolean;

/**
 * For each item in `before`, the index of the matching item in `after`, or -1.
 * Matches preserve order (a longest common subsequence). Common prefixes and
 * suffixes are matched first, so the quadratic part only covers the region
 * that actually changed.
 */
export function alignSequences<T>(before: readonly T[], after: readonly T[], eq: Eq<T>): number[] {
  const match = new Array<number>(before.length).fill(-1);

  let start = 0;
  while (start < before.length && start < after.length && eq(before[start]!, after[start]!)) {
    match[start] = start;
    start++;
  }
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && eq(before[endBefore - 1]!, after[endAfter - 1]!)) {
    endBefore--;
    endAfter--;
    match[endBefore] = endAfter;
  }

  const cells = (endBefore - start) * (endAfter - start);
  if (cells === 0) return match;
  const [a, b] = [before.slice(start, endBefore), after.slice(start, endAfter)];
  // Treating a middle that is too large as entirely changed only means those blocks are re-serialized, never lost.
  const middle = (cells > SPLIT_CELLS ? bySame(a, b, eq) : null) ?? (cells <= MAX_TABLE_CELLS ? byTable(a, b, eq) : []);
  middle.forEach((at, i) => void (at >= 0 && (match[start + i] = start + at)));
  return match;
}

/** Classic table of the longest common subsequence. */
function byTable<T>(before: readonly T[], after: readonly T[], eq: Eq<T>): number[] {
  const [n, m] = [before.length, after.length];
  const match = new Array<number>(n).fill(-1);
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = eq(before[i]!, after[j]!) ? table[(i + 1) * width + j + 1]! + 1 : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(before[i]!, after[j]!) && table[i * width + j] === table[(i + 1) * width + j + 1]! + 1) {
      match[i] = j;
      i++;
      j++;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) {
      i++;
    } else {
      j++;
    }
  }
  return match;
}

/** Matches the items that are the very same on both sides and stand there once, as many as kept their order, and aligns what lies
 * between them piece by piece: two edits far apart in a long note then cost no more than two edits. Null when there are none. */
function bySame<T>(before: readonly T[], after: readonly T[], eq: Eq<T>): number[] | null {
  const [here, there] = [placesOf(before), placesOf(after)];
  const pairs: Pair[] = [];
  before.forEach((item, i) => {
    const j = there.get(item);
    if (here.get(item) === i && j !== undefined && j >= 0) pairs.push([i, j]);
  });
  if (pairs.length === 0) return null;
  const match = new Array<number>(before.length).fill(-1);
  let [i, j] = [0, 0];
  for (const [a, b] of [...rising(pairs), [before.length, after.length] as const]) {
    if (i < a && j < b) alignSequences(before.slice(i, a), after.slice(j, b), eq).forEach((at, x) => void (at >= 0 && (match[i + x] = j + at)));
    if (a < before.length) match[a] = b;
    [i, j] = [a + 1, b + 1];
  }
  return match;
}

/** Where each item stands; -1 for one that stands in several places. */
function placesOf<T>(items: readonly T[]): Map<T, number> {
  const places = new Map<T, number>();
  items.forEach((item, at) => void places.set(item, places.has(item) ? -1 : at));
  return places;
}

type Pair = readonly [number, number];

/** The longest run of `pairs` (in the order of their first numbers) whose second numbers rise too. */
function rising(pairs: readonly Pair[]): Pair[] {
  /** For each length of run, the pair that ends one with the lowest number, and for each pair the one before it. */
  const ends: number[] = [];
  const previous = new Array<number>(pairs.length).fill(-1);
  pairs.forEach(([, value], at) => {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pairs[ends[middle]!]![1] < value) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[at] = ends[low - 1]!;
    ends[low] = at;
  });
  const run: Pair[] = [];
  for (let at = ends[ends.length - 1] ?? -1; at >= 0; at = previous[at]!) run.push(pairs[at]!);
  return run.reverse();
}
