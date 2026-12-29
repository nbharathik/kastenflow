// The view each tag was last left on, kept in this window's storage.

export const viewKey = (tag: string) => `kasten.tagview.${tag.toLowerCase()}`;

export function loadActive(tag: string): string | null {
  try {
    return localStorage.getItem(viewKey(tag));
  } catch {
    return null;
  }
}

export function saveActive(tag: string, name: string): void {
  try {
    localStorage.setItem(viewKey(tag), name);
  } catch {
    // The first view shows next time.
  }
}
