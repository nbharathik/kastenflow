// The last pages' text, sorted out into blocks and kept in memory, so that
// going back to a page, or opening one that was read ahead of the click, does
// not do it again. Kept by the text itself: a page that changed is another
// text, so an old one can never be shown for it.

import type { Node } from "@milkdown/kit/prose/model";

import { touch } from "../../../lib/lru";
import type { MarkdownCodec } from "../markdown/lossless";
import { loadMarkdown, type Loaded } from "../markdown/lossless";

/** Pages kept, and how many characters all of them may have. */
const MOST = 20;
const MOST_CHARS = 3_000_000;

const kept = new Map<string, Loaded<Node>>();
let chars = 0;

/** `body` in blocks. `keep` only for an editor of the shared schema: its blocks can be shown in the others. */
export function parsed(codec: MarkdownCodec<Node>, body: string, keep: boolean): Loaded<Node> {
  if (!keep) return loadMarkdown(codec, body);
  const known = touch(kept, body);
  if (known) return known;
  const loaded = loadMarkdown(codec, body);
  if (body.length > MOST_CHARS / 2) return loaded;
  kept.set(body, loaded);
  chars += body.length;
  for (const oldest of kept.keys()) {
    if (kept.size <= MOST && chars <= MOST_CHARS) break;
    kept.delete(oldest);
    chars -= oldest.length;
  }
  return loaded;
}

/** Whether `body` is sorted out already. */
export const isParsed = (body: string): boolean => kept.has(body);

/** Drops all of it: another vault is opened. */
export function forgetParsed(): void {
  kept.clear();
  chars = 0;
}
