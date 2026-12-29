// The animations in answers of the chat. Each block is looked at once, by its text: scrolling, or opening the chat again, finds what
// was made of it. A block that has just been written is put right by the model before it is shown; one in an old chat is only tried.
// What was put right is remembered on this computer, so tomorrow the same block shows the same animation.

import { create } from "zustand";

import { type Doing, isStopped, type Made, writeProgram } from "./writer";

export interface BlockRun {
  /** What is being done; null when it is ready. */
  doing: Doing | null;
  made: Made | null;
  error: string | null;
  /** The file it was kept as, so that it is not kept twice. */
  path?: string;
}

export interface BlockFrom {
  /** The block has just been written: what is wrong with it is put right. */
  fresh: boolean;
  /** What the person asked for. */
  words: string;
  model?: { provider: string | null; model: string | null };
}

export const useBlocks = create<{ runs: Record<string, BlockRun> }>(() => ({ runs: {} }));

const STORE = "kasten.animations.mended";
/** How many programs that were put right are remembered, and the longest one. */
const KEPT = 20;
const LONGEST = 40_000;

/** A short name for a block's text (FNV-1a, with its length). */
export function nameOf(code: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) hash = Math.imul(hash ^ code.charCodeAt(i), 0x01000193) >>> 0;
  return `${hash.toString(36)}-${code.length}`;
}

function mendedBefore(): [string, string][] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(saved) ? saved.filter((one): one is [string, string] => Array.isArray(one) && one.length === 2 && one.every((part) => typeof part === "string")) : [];
  } catch {
    return [];
  }
}
function remember(name: string, code: string): void {
  if (code.length > LONGEST) return;
  try {
    localStorage.setItem(STORE, JSON.stringify([...mendedBefore().filter(([other]) => other !== name), [name, code]].slice(-KEPT)));
  } catch {
    // Without room the block is only tried again the next time, as an old one is.
  }
}

const put = (name: string, change: Partial<BlockRun>) => useBlocks.setState(({ runs }) => ({ runs: { ...runs, [name]: { ...(runs[name] ?? { doing: null, made: null, error: null }), ...change } } }));
const stops = new Map<string, AbortController>();

async function run(name: string, draft: string, from: BlockFrom, most: number | undefined): Promise<void> {
  const stop = new AbortController();
  stops.set(name, stop);
  const best: { made?: Made } = {};
  put(name, { doing: { doing: "trying", things: 0 }, error: null });
  try {
    const made = await writeProgram({
      words: from.words.trim() || "What the program shows",
      draft,
      model: from.model,
      ...(most !== undefined && { most }),
      signal: stop.signal,
      onRound: (doing) => put(name, { doing }),
      onBest: (next) => (best.made = next),
    });
    put(name, { made, doing: null });
    if (made.rounds > 0) remember(name, made.code);
  } catch (err) {
    // Stopped while it was put right: what there is by then is shown.
    put(name, { ...best, doing: null, error: best.made || isStopped(err) ? null : err instanceof Error ? err.message : String(err) });
  } finally {
    stops.delete(name);
  }
}

/** Looks at a block the first time it is seen whole; does nothing when it was. */
export function openBlock(code: string, from: BlockFrom): void {
  const name = nameOf(code);
  if (useBlocks.getState().runs[name]) return;
  const mended = mendedBefore().find(([other]) => other === name)?.[1];
  void run(name, mended ?? code, from, from.fresh && !mended ? undefined : 0);
}

/** Puts right what is left in a block, because the person asked for it. */
export function mendBlock(code: string, from: BlockFrom): void {
  const name = nameOf(code);
  const now = useBlocks.getState().runs[name];
  if (now?.doing) return;
  void run(name, now?.made?.code ?? code, from, undefined);
}

export const stopBlock = (code: string): void => stops.get(nameOf(code))?.abort();
export const keptAs = (code: string, path: string): void => put(nameOf(code), { path });
