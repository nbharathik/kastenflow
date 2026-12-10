/** A count with a thousands separator: 12345 reads "12,345" (fixed locale, so it reads the same everywhere). */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}
