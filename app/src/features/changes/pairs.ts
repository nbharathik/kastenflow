// Which blocks of one version are which of the other: those that say the
// same, and between them those that are as alike as can be.

import type { Node } from "@milkdown/kit/prose/model";

import { alignSequences } from "../pages/markdown/align";
import { outline } from "../pages/editor/content";
import { likeness } from "./words";

/** Two blocks with less in common than this are not one block that was changed. */
const ALIKE = 0.3;
/** Past this many pairs in one stretch the blocks are not weighed against each other. */
const MOST_PAIRS = 2500;

/** The words of a block, with a space between its lines and cells. */
export const wordsOf = (node: Node) => node.textBetween(0, node.content.size, "\n", (leaf) => (leaf.type.name === "hardbreak" ? "\n" : JSON.stringify(leaf.attrs)));

/** What `pairUp` goes by. */
export interface Same<T> {
  key(one: T): string;
  /** How alike two of them are, from 0 to 1; below 0 they are never one. */
  alike(here: T, other: T): number;
}

export const sameNodes: Same<Node> = {
  key: outline,
  alike: (a, b) => (a.type !== b.type ? likeness(wordsOf(a), wordsOf(b)) - 0.1 : likeness(wordsOf(a), wordsOf(b))),
};

/** One of `here` and the one of `other` it is; null when there is none. */
export type Pair<T> = [T | null, T | null];

/** Each of `here` with the one of `other` it is, in order; those left over stand alone. Between two pairs come first all of `other`, or with `hereFirst` all of `here`. */
export function pairUp<T>(here: readonly T[], other: readonly T[], same: Same<T>, hereFirst: boolean): Pair<T>[] {
  const match = alignSequences(here.map(same.key), other.map(same.key), Object.is);
  const out: Pair<T>[] = [];
  let [i, j] = [0, 0];
  for (let at = 0; at <= here.length; at++) {
    if (at < here.length && match[at]! < 0) continue;
    const to = at < here.length ? match[at]! : other.length;
    out.push(...between(here.slice(i, at), other.slice(j, to), same));
    if (at < here.length) out.push([here[at]!, other[to]!]);
    [i, j] = [at + 1, to + 1];
  }
  return inOrder(out, hereFirst);
}

/** What is gone stands before what took its place. */
function inOrder<T>(pairs: Pair<T>[], hereFirst: boolean): Pair<T>[] {
  const out: Pair<T>[] = [];
  let [mine, theirs]: [Pair<T>[], Pair<T>[]] = [[], []];
  const flush = () => {
    out.push(...(hereFirst ? [...mine, ...theirs] : [...theirs, ...mine]));
    [mine, theirs] = [[], []];
  };
  for (const pair of pairs) {
    if (pair[0] !== null && pair[1] !== null) {
      flush();
      out.push(pair);
    } else (pair[0] === null ? theirs : mine).push(pair);
  }
  flush();
  return out;
}

function between<T>(a: readonly T[], b: readonly T[], { alike }: Same<T>): Pair<T>[] {
  const [n, m] = [a.length, b.length];
  const rest = (from: number, to: number, ofA: boolean): Pair<T>[] => (ofA ? a : b).slice(from, to).map((one) => (ofA ? [one, null] : [null, one]));
  if (n === 0 || m === 0) return [...rest(0, n, true), ...rest(0, m, false)];
  if (n * m > MOST_PAIRS) return n === m ? a.map((one, i) => [one, b[i]!]) : [...rest(0, n, true), ...rest(0, m, false)];
  const w = m + 1;
  const weight = new Float32Array(n * m);
  const best = new Float32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const how = alike(a[i]!, b[j]!);
      // The only one here and the only one there took each other's place.
      const pair = (weight[i * m + j] = how >= ALIKE ? how : n === 1 && m === 1 && how >= 0 ? ALIKE : 0);
      best[i * w + j] = Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!, pair > 0 ? pair + best[(i + 1) * w + j + 1]! : 0);
    }
  }
  const out: Pair<T>[] = [];
  let [i, j] = [0, 0];
  while (i < n && j < m) {
    const pair = weight[i * m + j]!;
    if (pair > 0 && Math.abs(best[i * w + j]! - (pair + best[(i + 1) * w + j + 1]!)) < 1e-4) out.push([a[i++]!, b[j++]!]);
    else if (best[(i + 1) * w + j]! >= best[i * w + j + 1]!) out.push([a[i++]!, null]);
    else out.push([null, b[j++]!]);
  }
  return [...out, ...rest(i, n, true), ...rest(j, m, false)];
}
