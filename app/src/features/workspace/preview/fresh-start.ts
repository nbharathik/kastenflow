// The browser preview's samples changed, twice. The first preview's notes go,
// with the open tabs and recent pages that point into them; this runs once,
// before the workspace reads its layout. The second one's stay in this
// browser's storage under their own key, since somebody may have written in
// them; its tabs close by themselves, as their pages are not there. The
// desktop app never had these keys.

/** Where the first and the second preview kept their notes, and where the preview keeps them now. */
export const OLD_PREVIEW_KEY = "kasten.preview-vault";
export const KEPT_PREVIEW_KEY = "kasten.preview-vault.2";
export const PREVIEW_KEY = "kasten.preview-vault.3";

export function freshStart(storage: Pick<Storage, "getItem" | "removeItem">): boolean {
  if (storage.getItem(OLD_PREVIEW_KEY) === null || [KEPT_PREVIEW_KEY, PREVIEW_KEY].some((key) => storage.getItem(key) !== null)) return false;
  for (const key of [OLD_PREVIEW_KEY, "kasten.layout", "kasten.recent"]) storage.removeItem(key);
  return true;
}

try {
  freshStart(localStorage);
} catch {
  // No storage: nothing was kept.
}
