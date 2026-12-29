// Putting tags back where they were in a page's list. The vault adds a tag at
// the end, so an undo that only added it would leave the list in another
// order than it had.

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const among = (tags: readonly string[], tag: string) => tags.some((one) => same(one, tag));
/** A tag the vault takes as it is written; one it would change or leave out is never taken off only to put it back. */
const plain = (tag: string) => /^[\p{L}\p{N}_\-/]+$/u.test(tag);

/**
 * What `setTags` is to add and take off so that `gone` is back in a page that had the tags `was` and has `now`, each at its old place:
 * what stood after the first of them is taken off and put on again in the same change. A tag that came since stays, before those.
 */
export function tagsBack(was: readonly string[], now: readonly string[], gone: readonly string[]): [add: string[], remove: string[]] {
  const first = was.findIndex((tag) => among(gone, tag));
  const after = first < 0 ? [] : was.slice(first).filter((tag) => among(gone, tag) || among(now, tag));
  if (after.length === 0 || !after.every(plain)) return [[...gone], []];
  return [after, after.filter((tag) => among(now, tag))];
}
