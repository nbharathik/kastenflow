// Putting one part of an earlier version back into the page as it is now. The
// rest of the page stays byte for byte as it is.

import { detectEol } from "../pages/markdown/codec";
import { made, textChanges, type TextChanges } from "../changes/text-changes";

/** Where each block of the earlier version stands in the page now; -1 for one that is not there. */
function standsNow({ afterBlocks, changes }: TextChanges): number[] {
  const now = new Array<number>(afterBlocks.length).fill(-1);
  const parts = changes.flatMap((change) => change.parts).sort((p, q) => p.afterBlocks.from - q.afterBlocks.from || p.beforeBlocks.from - q.beforeBlocks.from);
  let [then, here] = [0, 0];
  const same = (until: number) => {
    while (then < until) now[then++] = here++;
  };
  for (const { afterBlocks: x, beforeBlocks: y } of parts) {
    same(x.from);
    // A block with other words is still that block.
    if (x.to - x.from === 1 && y.to - y.from === 1) now[x.from] = y.from;
    then = Math.max(then, x.to);
    here = Math.max(here, y.to);
  }
  same(afterBlocks.length);
  for (const { kind, parts } of changes) if (kind === "moved") now[parts[1]!.afterBlocks.from] = parts[0]!.beforeBlocks.from;
  return now;
}

/** `now` with block number `at` of `then` in it again, in the place it had: null when it is there as it was. */
export function withPart(now: string, then: string, at: number): string | null {
  const all = textChanges(now, then);
  const block = all.afterBlocks[at];
  const change = all.changes.find(({ parts }) => parts.some(({ afterBlocks: x }) => at >= x.from && at < x.to));
  if (!block || !change) return null;
  const eol = detectEol(now === "" ? then : now);
  const words = block.src.replace(/\r?\n/g, eol);
  // Twice, as the only change it would bring the whole earlier version, with the space between its other blocks.
  if (change.kind === "moved") return made({ ...all, changes: [change, change] }, change);
  const { beforeBlocks: here, afterBlocks: there } = change.parts[0]!;
  if (here.to - here.from === 1 && there.to - there.from === 1) {
    const { start, end } = all.beforeBlocks[here.from]!;
    return now.slice(0, start) + words + now.slice(end);
  }

  const stands = standsNow(all);
  let near = at - 1;
  while (near >= 0 && stands[near]! < 0) near--;
  const items = (one: { kind: string } | undefined) => block.kind === "item" && one?.kind === "item";
  if (near >= 0) {
    const last = all.beforeBlocks[stands[near]!]!;
    const next = all.beforeBlocks[stands[near]! + 1];
    const gap = items(last) ? eol : eol + eol;
    // What follows has to stay a block of its own.
    const apart = !next || items(next) || /\n[ \t]*\r?\n/.test(now.slice(last.end, next.start)) ? "" : eol;
    return now.slice(0, last.end) + gap + words + apart + now.slice(last.end);
  }
  // Nothing before it is left: over what came next, or at the end.
  let after = at + 1;
  while (after < stands.length && stands[after]! < 0) after++;
  const next = after < stands.length ? all.beforeBlocks[stands[after]!] : undefined;
  if (next) return now.slice(0, next.start) + words + (items(next) ? eol : eol + eol) + now.slice(next.start);
  const text = now.trimEnd();
  return text === "" ? words + eol : now.slice(0, text.length) + eol + eol + words + (now.slice(text.length) || eol);
}
