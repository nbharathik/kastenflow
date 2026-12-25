// The part of a text change worth showing on a card: the blocks that changed
// with one block either side, in both versions. What is left out is the same
// in both, so what is drawn between the two is the change itself. Pure.

import type { TextBlock } from "../changes/blocks";
import type { TextChanges } from "../changes/text-changes";

export interface Excerpt {
  before: string;
  after: string;
}

export function excerptOf({ before, after, beforeBlocks, afterBlocks, changes }: TextChanges): Excerpt {
  const [shownBefore, shownAfter] = [new Set<number>(), new Set<number>()];
  for (const { beforeBlocks: a, afterBlocks: b } of changes.flatMap(({ parts }) => parts)) {
    for (let i = a.from; i < a.to; i++) shownBefore.add(i);
    for (let i = b.from; i < b.to; i++) shownAfter.add(i);
  }
  const [changedBefore, changedAfter] = [new Set(shownBefore), new Set(shownAfter)];
  // The blocks that did not change are the same ones in the same order: the nth here is the nth there.
  const same = (blocks: readonly TextBlock[], changed: ReadonlySet<number>) => blocks.flatMap((_, i) => (changed.has(i) ? [] : [i]));
  const [sameBefore, sameAfter] = [same(beforeBlocks, changedBefore), same(afterBlocks, changedAfter)];
  const near = (i: number, changed: ReadonlySet<number>) => changed.has(i - 1) || changed.has(i + 1);
  sameAfter.forEach((b, n) => {
    const a = sameBefore[n];
    if (a === undefined || !(near(a, changedBefore) || near(b, changedAfter))) return;
    shownBefore.add(a);
    shownAfter.add(b);
  });
  return { before: cut(before, beforeBlocks, shownBefore), after: cut(after, afterBlocks, shownAfter) };
}

/** The text of the blocks in `shown`: runs of them as they stand, with an empty line where something is left out. */
function cut(text: string, blocks: readonly TextBlock[], shown: ReadonlySet<number>): string {
  const runs: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    if (!shown.has(i)) continue;
    const { start } = blocks[i]!;
    while (shown.has(i + 1)) i++;
    runs.push(text.slice(start, blocks[i]!.end));
  }
  return runs.length > 0 ? `${runs.join("\n\n")}\n` : "";
}
