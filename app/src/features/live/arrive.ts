// What to do with a change that arrives for a page someone may be writing in.
// The person wins: a change to the block being written in waits, one that
// clashes with words not saved yet becomes a suggestion, the rest goes in.

import { joined, textChanges, textWith, type Span } from "../changes/text-changes";
import { mergeWords } from "../workspace/page/merge-words";

export interface Arriving {
  /** What both sides started from. */
  base: string;
  /** What the editor shows. */
  mine: string;
  /** What the file has now. */
  theirs: string;
  /** The block being written in, as a stretch of `mine`. */
  writing: Span | null;
}

export interface Arrived {
  /** What the editor is to show now. */
  shown: string;
  /** What the page is once nothing waits any more: this is what belongs in the file. */
  whole: string;
  /** The page with their version of what clashed, when something did. */
  clash: string | null;
}

/** The page without what its links point at. */
const unlinked = (text: string) => text.replace(/\[\[[^\]\n]*\]\]|\]\([^)\n]*\)/g, "[]");

/** The page with links that follow a rename and the words typed around them; null when more than links changed. A link is not a matter
 * of taste to be asked about: left as it was, it would lead nowhere. */
const followed = (base: string, mine: string, theirs: string) => (unlinked(base) === unlinked(theirs) ? mergeWords(base, mine, theirs) : null);

export function arrive({ base, mine, theirs, writing }: Arriving): Arrived {
  const links = mine === base ? null : followed(base, mine, theirs);
  if (links !== null) return { shown: links, whole: links, clash: null };
  const both = joined(base, mine, theirs);
  const clash = both.apart > 0 ? both.theirs : null;
  // Words not saved yet have to be saved with the page as a whole: nothing is held back then.
  if (!writing || mine !== base) return { shown: both.text, whole: both.text, clash };
  const all = textChanges(mine, both.text);
  const written = (index: number) => {
    const block = all.beforeBlocks[index]!;
    return block.start < writing.to && block.end > writing.from;
  };
  const touches = all.changes.filter((change) =>
    change.parts.some(({ beforeBlocks }) => {
      for (let i = beforeBlocks.from; i < beforeBlocks.to; i++) if (written(i)) return true;
      return false;
    }),
  );
  const shown = touches.length === 0 ? both.text : textWith(all, (change) => !touches.includes(change));
  return { shown, whole: both.text, clash };
}
