// Reading what this browser's storage keeps, which may be missing, broken or
// from another version: nothing in it is taken as it stands.

/** An object as it was saved: what it holds is not checked yet. */
export type Saved = Record<string, unknown>;

/** What is saved under `key`; null for nothing, or something broken. */
export function readSaved(key: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
    return saved && typeof saved === "object" ? (saved as Saved) : null;
  } catch {
    return null;
  }
}

/** The names in a saved list; none when it is not a list. */
export const names = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
