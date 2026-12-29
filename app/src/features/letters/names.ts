// The letters each thing is given. Pure: the same things in the same order
// always have the same letters.

/** The letters in the order they are handed out: the resting fingers first. */
export const KEYS = "fjdkslaghrueiwotyvmcnbpqxz";

/** The most things that can have letters at once. */
export const MOST = KEYS.length ** 2;

/** Letters for things that come in groups (the sidebar, the bar, the page …), `sizes` being how many each has. A few things
 * have one letter each. More have two, and then every group starts with a letter of its own: what changes in the page leaves
 * the sidebar's letters alone, and things that are near each other start alike. No name is the start of another. */
export function namesFor(sizes: readonly number[]): string[] {
  const all = sizes.reduce((sum, size) => sum + size, 0);
  if (all <= KEYS.length) return [...KEYS.slice(0, all)];
  const starts = sizes.reduce((sum, size) => sum + Math.ceil(size / KEYS.length), 0);
  // Too many groups for a start each: one after the other, as if they were one.
  if (starts > KEYS.length) return Array.from({ length: Math.min(all, MOST) }, (_, i) => two(Math.floor(i / KEYS.length), i % KEYS.length));
  let start = 0;
  return sizes.flatMap((size) => {
    const from = start;
    start += Math.ceil(size / KEYS.length);
    return Array.from({ length: size }, (_, i) => two(from + Math.floor(i / KEYS.length), i % KEYS.length));
  });
}

const two = (first: number, second: number): string => KEYS[first]! + KEYS[second]!;

/** The letter a key press means, or null. On a keyboard that writes another alphabet, the key's place says which. */
export function letterOf(event: Pick<KeyboardEvent, "key" | "code">): string | null {
  const key = event.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  if (/^[\d\s\p{P}]$/u.test(key)) return null;
  return /^Key([A-Z])$/.exec(event.code)?.[1]?.toLowerCase() ?? null;
}
