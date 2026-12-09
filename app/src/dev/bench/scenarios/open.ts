// Opening a short, a medium and a long page: the first visit, then revisits.

import { median } from "../measure";
import { openAndWait, timedOpen } from "../open-page";
import { otherPage, pickPages, type BenchOpts } from "../pages";
import { environment, round, summarise, type Report, type Run } from "../report";

export async function open(opts: BenchOpts = {}): Promise<Report> {
  const pick = pickPages(opts);
  const runsEach = opts.runs ?? 10;
  const all: Run[] = [];
  const bySize: Record<string, { path: string; firstMs: number; revisitMedian: number }> = {};
  for (const size of ["short", "medium", "long"] as const) {
    const path = pick[size];
    const away = otherPage([path]);
    // The first visit: this page was not the open one, and its note may not have been read yet.
    await openAndWait(away);
    const first = await timedOpen(path);
    const revisits: Run[] = [];
    for (let i = 0; i < runsEach; i++) {
      await openAndWait(away);
      revisits.push(await timedOpen(path));
    }
    bySize[size] = { path, firstMs: round(first.ms), revisitMedian: round(median(revisits.map((r) => r.ms))) };
    all.push(...revisits);
  }
  return summarise("open", environment(), all, { bySize, runsEach });
}
