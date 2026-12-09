// Going back to a page kept open in another tab: how long until it is shown.

import { useWorkspace } from "../../../features/workspace/store";
import { nextMark } from "../../../lib/trace";
import { openAndWait, sleep } from "../open-page";
import { otherPages, type BenchOpts } from "../pages";
import { environment, round, summarise, type Report, type Run } from "../report";

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()))));

export async function kept(opts: BenchOpts = {}): Promise<Report> {
  const store = useWorkspace.getState();
  if (typeof store.openTab !== "function" || typeof store.selectTab !== "function") {
    return summarise("kept", environment(), [], { skipped: "The workspace store has no tab actions" });
  }
  const chosen = opts.paths && opts.paths.length >= 2 ? opts.paths : otherPages(2);
  const a = chosen[0] ?? "";
  const b = chosen[1] ?? "";
  const runs: Run[] = [];
  const how: string[] = [];
  for (let i = 0; i < (opts.runs ?? 10); i++) {
    await openAndWait(a);
    store.openPath(b, "tab");
    await sleep(600);
    const { layout } = useWorkspace.getState();
    const pane = layout.panes.find((p) => p.id === layout.focus) ?? layout.panes[0];
    const tab = pane?.tabs.find((t) => t.place.path === a);
    if (!pane || !tab) return summarise("kept", environment(), runs, { skipped: `The tab of ${a} was not found after opening ${b} in a tab` });
    const from = performance.now();
    const painted = nextMark("open:painted", { timeoutMs: 1500 }).then((t) => ({ t, by: "open:painted" }), () => null);
    useWorkspace.getState().selectTab(pane.id, tab.id);
    const next = frame().then((t) => ({ t, by: "frame" }));
    const done = await Promise.race([painted, next]);
    runs.push({ ms: round((done?.t ?? performance.now()) - from), marks: [] });
    how.push(done?.by ?? "none");
    await sleep(300);
  }
  return summarise("kept", environment(), runs, { pages: [a, b], endedBy: how });
}
