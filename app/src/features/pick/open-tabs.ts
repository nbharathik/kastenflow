// Opening many pages in tabs, from every bar and list that offers it. A few
// open at once; of a long pick the first twenty do, and the notice says so and
// opens the rest for whoever meant it.

import { useWorkspace } from "../workspace/store";

/** More pages than this are not all opened at once. */
export const TABS_AT_ONCE = 20;

const placesOf = (paths: readonly string[]) => paths.map((path) => ({ view: "page" as const, path }));

export function openManyInTabs(paths: readonly string[]): void {
  const { openTabs, toast } = useWorkspace.getState();
  if (paths.length === 0) return;
  openTabs(placesOf(paths.slice(0, TABS_AT_ONCE)));
  const all = paths.length.toLocaleString();
  if (paths.length <= TABS_AT_ONCE) toast(`Opened ${all} in tabs`);
  else toast(`Opened the first ${TABS_AT_ONCE} of ${all} in tabs`, { label: `Open all ${all}`, run: () => useWorkspace.getState().openTabs(placesOf(paths)) });
}
