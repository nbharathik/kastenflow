// Whether this window shows one file alone, and which (own-window.ts opens
// such windows). Every window asks as it starts, so this is a small file.

import { isDraft } from "./drafts";

/** What names the file in the window's address. */
export const PARAM = "window";

/** The files that can have a window. */
export const hasOwnWindow = (path: string | undefined): path is string => path !== undefined && !isDraft(path) && /\.(md|canvas|deck)$/.test(path);

/** The file this window shows alone; null in the app's main window. */
export function ownPath(search: string = location.search): string | null {
  const path = new URLSearchParams(search).get(PARAM) ?? undefined;
  return hasOwnWindow(path) ? path : null;
}

/** Whether this window is a page's own: read once, as it cannot change. */
export const inOwnWindow = ownPath() !== null;
