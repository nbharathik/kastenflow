// The first deck of a session, until its slide is drawn, and the same deck once
// more. Run it first after a reload: a deck that was opened before has loaded the
// editor and the slide engine already.

import { useDecks } from "../../../features/slides/store";
import { useWorkspace } from "../../../features/workspace/store";
import { longTasks } from "../measure";
import { goHome, sleep } from "../open-page";
import type { BenchOpts } from "../pages";
import { environment, round, summarise, type Report, type Run } from "../report";

/** The slide on the editor's canvas, with something on it. */
const slide = () => [...document.querySelectorAll(".ks-page .ks-slide")].some((el) => el.checkVisibility() && el.childElementCount > 0);

async function timedDeck(path: string): Promise<Run> {
  const tasks = longTasks();
  tasks.start();
  const from = performance.now();
  useWorkspace.getState().openPath(path);
  try {
    while (!slide()) {
      if (performance.now() - from > 30_000) throw new Error(`${path} drew no slide within 30 s`);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return { ms: round(performance.now() - from), marks: [], longTasks: tasks.stop() };
  } catch (error) {
    tasks.stop();
    throw error;
  }
}

export async function firstDeck(opts: BenchOpts = {}): Promise<Report> {
  const path = opts.paths?.[0] ?? useDecks.getState().list[0]?.path;
  if (!path) return summarise("first-deck", environment(), [], { skipped: "The vault has no deck" });
  const warm = performance.getEntriesByType("resource").some((e) => /slides_wasm/.test(e.name));
  const first = await timedDeck(path);
  await sleep(1000);
  goHome();
  await sleep(500);
  const second = await timedDeck(path);
  goHome();
  return summarise("first-deck", environment(), [first], { path, secondMs: second.ms, engineLoadedBefore: warm });
}
