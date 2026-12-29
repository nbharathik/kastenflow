// The views drawn in open pages now. A page can be read from its file again
// while a view in it is waiting for something, such as a page being made: its
// change then goes to the same view as it stands in the page now.

import type { PagesViewApi } from "../pages/editor/links";

interface Live {
  api: PagesViewApi;
  page: () => string;
}

const live = new Set<Live>();

/** Makes a view known while it is drawn; answers with how to forget it. */
export function known(entry: Live): () => void {
  live.add(entry);
  return () => void live.delete(entry);
}

/** Changes the text of `entry`'s view. False when neither it nor the same view drawn anew can be changed. */
export function changeView({ api, page }: Live, edit: (source: string) => string): boolean {
  if (api.change(edit)) return true;
  if (api.open()) return false;
  const [path, source] = [page(), api.source()];
  return [...live].some((other) => other.api !== api && other.page() === path && other.api.source() === source && other.api.change(edit));
}
