// Back to a page that was typed in: words are written, another page is opened in
// the same tab, and Back shows the first again. Its text must be there as it was
// left, and undo must still take the words back.

import { useWorkspace } from "../../../features/workspace/store";
import { typeInto, undoTo } from "../keys";
import { openAndWait, sleep } from "../open-page";
import { otherPages, type BenchOpts } from "../pages";
import { environment, round, summarise, type Report, type Run } from "../report";
import { shownEditor, shownText, watchPage, whenShown } from "../watch-page";

const pageText = () => shownEditor()?.textContent ?? "";
const TYPED = " words to take back";

export async function back(opts: BenchOpts = {}): Promise<Report> {
  const [a = "", b = ""] = opts.paths && opts.paths.length >= 2 ? opts.paths : otherPages(2);
  const runs: Run[] = [];
  let undone = 0;
  const rounds = opts.runs ?? 5;
  for (let i = 0; i < rounds; i++) {
    await openAndWait(a);
    await sleep(300);
    const before = pageText();
    if (!typeInto(TYPED)) throw new Error(`${a} could not be typed in`);
    // Long enough for the words to be saved.
    await sleep(1500);
    const left = shownText();
    await openAndWait(b);
    await sleep(300);
    const watched = await watchPage();
    const from = performance.now();
    useWorkspace.getState().goBack();
    const ms = round((await whenShown((text) => text === left)) - from);
    await sleep(300);
    runs.push({ ms, marks: [], seen: watched.stop() });
    if (await undoTo(before, pageText, 5)) undone++;
    await sleep(1500);
  }
  return summarise("back", environment(), runs, { pages: [a, b], undone, rounds });
}
