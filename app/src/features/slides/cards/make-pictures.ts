// Draws the pictures of slides one after the other while the window has nothing else to do: what is under the pointer first, then what the
// cards in view show, then the slides behind them to leaf through, then the cards that were scrolled past.

import type { Deck } from "@kasten-slides/wasm";

import { whenIdle } from "../../../lib/idle";
import { setCapped } from "../../../lib/lru";
import { useWorkspace } from "../../workspace/store";
import { canKeep } from "./picture-disk";
import { holds, keepPicture, recall } from "./pictures";
import type { PictureKey } from "./picture-key";

export const RANK = { now: 0, face: 1, near: 2, ahead: 3, gone: 4 } as const;
export type Rank = (typeof RANK)[keyof typeof RANK];

export interface Wanted extends PictureKey {
  deck: Deck;
  index: number;
  width: number;
  rank: Rank;
}

type Draw = (deck: Deck, index: number, width: number) => Promise<Blob | null>;

const draw: Draw = async (deck, index, width) => (await import("../slide-shots")).slidePicture(deck, index, width);
let drawer = draw;

/** What each card wants now. */
const wanted = new Map<object, readonly Wanted[]>();
/** What cards showed that were scrolled past before their picture was made. It is made when nothing else is left to do, for the way back. */
const passed = new Map<string, Wanted>();
const MOST_PASSED = 100;
/** Made once in this run. Where there are more than can be held, those to leaf through are not made over and over: one that went comes when it is shown. */
const done = new Set<string>();
/** Slides that would not be drawn; they are shown as they are. */
const failed = new Set<string>();
/** Some windows will not give a drawing back as a picture. After this many in a row that came to nothing, with none that did, it is not tried again. */
const GIVE_UP = 3;
let inARow = 0;
let drewOne = false;
let running = false;
let canDraw: boolean | null = null;

/** Whether this window makes pictures: it can draw, and has not refused. */
export const makesPictures = (): boolean => (canDraw ??= canKeep() && document.createElement("canvas").getContext("2d") !== null) && (drewOne || inARow < GIVE_UP);

function next(): Wanted | null {
  let best: Wanted | null = null;
  for (const list of [...wanted.values(), passed.values()]) {
    for (const one of list) {
      if ((best && one.rank >= best.rank) || holds(one.key) || failed.has(one.key) || (one.rank >= RANK.near && done.has(one.key))) continue;
      best = one;
      if (one.rank === RANK.now) return best;
    }
  }
  return best;
}

/** Until the window is at rest: at most a moment for what is waited for, longer for the rest. */
const rest = (rank: Rank): Promise<void> => new Promise((resolve) => void (rank === RANK.now ? setTimeout(resolve, 0) : whenIdle(resolve, rank === RANK.face ? 2000 : 10_000)));

async function run(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (let job = next(); job && makesPictures(); job = next()) {
      await rest(job.rank);
      // The pointer may have gone elsewhere meanwhile.
      job = next();
      if (!job) break;
      passed.delete(job.key);
      done.add(job.key);
      const { client } = useWorkspace.getState();
      if ((await recall([job.key])).has(job.key)) continue;
      const picture = await drawer(job.deck, job.index, job.width).catch(() => null);
      // Drawn for a vault that was closed meanwhile.
      if (client !== useWorkspace.getState().client) continue;
      if (picture) {
        drewOne = true;
        inARow = 0;
        keepPicture(job.key, picture, job.lasting);
      } else {
        inARow++;
        failed.add(job.key);
      }
    }
  } finally {
    running = false;
  }
}

/** Says which pictures `who` wants from now on, in place of those before; none when it is gone. */
export function wantPictures(who: object, list: readonly Wanted[]): void {
  if (list.length > 0) wanted.set(who, list);
  else {
    const face = wanted.get(who)?.find((one) => one.rank === RANK.face);
    wanted.delete(who);
    if (face && !holds(face.key)) setCapped(passed, face.key, { ...face, rank: RANK.gone }, MOST_PASSED);
  }
  void run();
}

/** Another vault: what was asked for the one before is let go. */
useWorkspace.subscribe((now, was) => {
  if (now.client === was.client) return;
  passed.clear();
  done.clear();
  failed.clear();
});

/** For tests: another way to draw, and a fresh start. */
export function drawPicturesWith(own: Draw | null): void {
  drawer = own ?? draw;
  wanted.clear();
  passed.clear();
  done.clear();
  failed.clear();
  inARow = 0;
  drewOne = false;
  canDraw = own ? true : null;
}
