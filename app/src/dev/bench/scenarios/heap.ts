// The JS heap at the start, after 20 opens, after going Home and after a
// minute idle. It is steady when the heap after closing stays within 10% of
// the start. Chromium only: elsewhere the heap is unknown and said so.

import { heapMb } from "../measure";
import { goHome, openAndWait, sleep } from "../open-page";
import { otherPages, type BenchOpts } from "../pages";
import { environment, round, summarise, type Report } from "../report";

export async function heap(opts: BenchOpts = {}): Promise<Report> {
  const pages = opts.paths && opts.paths.length >= 2 ? opts.paths : otherPages(5);
  const mb = () => {
    const value = heapMb();
    return value === null ? null : round(value);
  };
  const start = mb();
  for (let i = 0; i < 20; i++) await openAndWait(pages[i % pages.length] ?? "");
  const afterOpens = mb();
  goHome();
  const afterHome = mb();
  await sleep(60_000);
  const afterIdle = mb();
  const within = (value: number | null) => (start !== null && value !== null ? value <= start * 1.1 : null);
  // The brief's measure is the heap after closing; the idle figure is kept beside it.
  const steady = within(afterHome);
  return summarise("heap", environment(), [], { start, afterOpens, afterHome, afterIdle, steady, steadyAfterIdle: within(afterIdle), note: start === null ? "performance.memory is not available in this browser" : undefined });
}
