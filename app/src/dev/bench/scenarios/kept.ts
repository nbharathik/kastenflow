// Going back to a page kept open in another tab: how long until its text can be
// read, and how long the page stood empty before that.

import { openTwo, showTab, timedTab, closeShown } from "../tabs";
import { otherPages, type BenchOpts } from "../pages";
import { sleep } from "../open-page";
import { environment, summarise, type Report, type Run } from "../report";
import { shownText, whenShown } from "../watch-page";

export async function kept(opts: BenchOpts = {}): Promise<Report> {
  const [a = "", b = ""] = opts.paths && opts.paths.length >= 2 ? opts.paths : otherPages(2);
  await openTwo(a, b);
  const textB = shownText() ?? "";
  showTab(a);
  await whenShown((text) => text !== textB);
  await sleep(300);
  const textA = shownText() ?? "";
  const runs: Run[] = [];
  for (let i = 0; i < (opts.runs ?? 10); i++) {
    await timedTab(b, textB);
    runs.push(await timedTab(a, textA));
  }
  showTab(b);
  closeShown();
  return summarise("kept", environment(), runs, { pages: [a, b] });
}
