// A letter in a heading of the longest page, beside the same letter in a
// paragraph: a heading once cost a second update through the whole page for each
// letter. What was typed is taken back at the end.

import { timedKeys, undoTo } from "../keys";
import { median } from "../measure";
import { openAndWait, sleep } from "../open-page";
import { pickPages, type BenchOpts } from "../pages";
import { environment, round, summarise, worstSeen, type Report } from "../report";
import { shownEditor } from "../watch-page";

const PARAGRAPH = ":scope > p";
const HEADING = "h1, h2, h3";
const LETTERS = "a heading that grows";

export async function heading(opts: BenchOpts = {}): Promise<Report> {
  const path = pickPages(opts).long;
  await openAndWait(path);
  await sleep(500);
  const first = (what: string) => shownEditor()?.querySelector(what) ?? undefined;
  // These two and not the whole page: its formulas and code are drawn as they come into view, which changes its text.
  const typedIn = () => [PARAGRAPH, HEADING].map((what) => first(what)?.textContent ?? "").join("\n");
  if (!first(HEADING)) throw new Error(`${path} has no heading to type in`);
  const text = typedIn();
  const paragraph = await timedKeys(LETTERS, () => first(PARAGRAPH));
  const runs = await timedKeys(LETTERS, () => first(HEADING));
  const restored = await undoTo(text, typedIn, 2 * LETTERS.length);
  return summarise("heading", environment(), runs, {
    path,
    paragraph: { median: round(median(paragraph.map((r) => r.ms))), seen: worstSeen(paragraph) },
    restored,
  });
}
