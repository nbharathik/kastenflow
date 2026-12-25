// Second versions of a page, known by their names: one kept when a file
// changed outside KastenFlow met edits here, and one kept when two computers
// changed the same lines.

/** `library/Plan (conflict 2026-10-11 09-30).md` and `library/Plan (from other computer 2026-10-11 09-30).md` were made from `library/Plan.md`. */
export function originalOf(copy: string): string | null {
  const original = copy.replace(/ \((?:conflict|from other computer) [^)]*\)(?=(\.[^./]+)+$)/, "");
  return original === copy ? null : original;
}

/** Whether a sync left this copy: the other computer's version, beside this one's. */
export const fromOtherComputer = (copy: string): boolean => / \(from other computer [^)]*\)(\.[^./]+)+$/.test(copy);
