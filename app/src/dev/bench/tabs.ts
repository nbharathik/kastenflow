// Two pages in two tabs, and going from one tab to the other.

import { useWorkspace } from "../../features/workspace/store";
import { openAndWait, sleep } from "./open-page";
import { round, type Run } from "./report";
import { shownText, watchPage, whenShown } from "./watch-page";

/** Opens `a` here and `b` in a tab beside it, and lets both settle. `b` is shown. */
export async function openTwo(a: string, b: string): Promise<void> {
  await openAndWait(a);
  const first = shownText();
  useWorkspace.getState().openPath(b, "tab");
  await whenShown((text) => text !== first);
  await sleep(600);
}

/** Shows the tab that holds `path`. */
export function showTab(path: string): void {
  const { layout, selectTab } = useWorkspace.getState();
  const pane = layout.panes.find((p) => p.id === layout.focus) ?? layout.panes[0];
  const tab = pane?.tabs.find((t) => t.place.path === path);
  if (!pane || !tab) throw new Error(`No tab shows ${path}`);
  selectTab(pane.id, tab.id);
}

/** Goes to the tab of `path` and waits until its text, which starts with `text`, is drawn. */
export async function timedTab(path: string, text: string): Promise<Run> {
  const watched = await watchPage();
  const from = performance.now();
  showTab(path);
  try {
    const ms = round((await whenShown((now) => now === text)) - from);
    await sleep(300);
    return { ms, marks: [], seen: watched.stop() };
  } catch (error) {
    watched.stop();
    throw error;
  }
}

/** Closes the tab shown, so that a scenario leaves the window as it was. */
export function closeShown(): void {
  useWorkspace.getState().closeTab();
}
