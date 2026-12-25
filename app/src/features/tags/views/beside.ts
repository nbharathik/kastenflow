// Shows a view's page beside it. Every view does this through here, so that
// how a page is shown beside a list is decided in one place.

import { usePeek } from "../../peek/store";
import { useWorkspace } from "../../workspace/store";

/** Shows the page at `path` beside the view, or closes what is beside it. */
export function openBeside(path: string | null): void {
  if (path === null) usePeek.getState().close();
  else useWorkspace.getState().openPath(path, "peek-side");
}

/** The row whose page was opened beside, for a view's keys. It stays the row while a link is followed in the peek. */
export const useBeside = (): string | null => usePeek((s) => (s.peek?.mode === "side" ? s.row : null));

/** Whether that page is shown beside, asked once: for a key that opens and closes it. */
export const isBeside = (path: string): boolean => {
  const { peek } = usePeek.getState();
  return peek?.mode === "side" && peek.path === path;
};
