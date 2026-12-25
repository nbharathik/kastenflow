// The right-click menu, and all sending. A click keeps what was clicked and
// sends it to where the last capture went; the popup keeps its own and asks for
// it to be sent, so that it goes on when the popup is closed. The toolbar button
// says how it went: a tick, a mark the popup explains, or how many clips wait.
// Written against `BackgroundEnv`, so a stand-in browser runs it in tests.

import { buildPicture, MOST_PICTURE, type Area } from "./area.js";
import { MENU_ITEMS, requestFromMenu, type Built } from "./capture.js";
import { sendClip, sendWaiting, type Outcome, type SendEnv } from "./deliver.js";
import type { MenuClick, ReadTab, Tab } from "./env.js";
import { loadSettings } from "./settings.js";
import { FULL, keepClip, makeClip, tell, titleOf, waitingClips, type Clip } from "./waiting.js";

/** What a mark on the toolbar button says: sent, look here, or that clips wait. */
export type Mark = "good" | "bad" | "waits";

/** What the background needs of the browser. */
export interface BackgroundEnv extends SendEnv {
  read: ReadTab;
  /** Puts a mark on the toolbar button; an empty one takes it off. */
  badge(text: string, mark: Mark): void;
  /** Adds an entry to the right-click menu. */
  addMenu(item: { id: string; title: string; contexts: readonly string[] }): void;
  /** Takes the menu away (the browser keeps it between runs, so it is made afresh). */
  clearMenus(): Promise<void>;
  /** Lets the person draw a box in a tab, whose place comes back to `onArea`. False when the browser will not (its own pages). */
  pickArea(tabId: number): Promise<boolean>;
  /** A picture of the tab in front in a window, as a PNG's data address. */
  shoot(windowId: number | undefined): Promise<string>;
  /** The part `area` of a picture as a PNG in base64, in at most `most` characters. */
  crop(dataUrl: string, area: Area, most: number): Promise<string>;
  /** Calls `then` after a pause. */
  later(then: () => void, ms: number): void;
}

/** The browser's own pages, its store and its PDF viewer let no extension draw on them. */
export const NO_AREA = "This page does not let an extension take a picture of an area.";

/** How long a tick stays on the toolbar button. */
const BADGE_MS = 4000;

/** Makes the right-click menu: page, selection, link, picture and an area. */
export async function makeMenus(env: BackgroundEnv): Promise<void> {
  await env.clearMenus();
  for (const item of MENU_ITEMS) env.addMenu(item);
}

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** One sending at a time: two would send the same clips twice. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work, work);
  last = next.catch(() => {});
  return next;
}

/** The mark that stays: how many clips wait in this browser. */
async function showWaiting(env: BackgroundEnv): Promise<void> {
  const { length } = await waitingClips(env.storage);
  env.badge(length > 0 ? String(length) : "", "waits");
}

/** Sends what waits: when the browser starts, and when the popup asks. */
export async function sendNow(env: BackgroundEnv): Promise<Record<string, Outcome>> {
  const out = await inTurn(() => sendWaiting(env));
  await showWaiting(env);
  return out;
}

/** Sends what a right-click chose to Kasten, and says how it went. */
export async function onMenuClick(env: BackgroundEnv, click: MenuClick, tab: Tab | undefined): Promise<void> {
  if (click.menuItemId === "kasten-area") {
    if (tab?.id === undefined || !(await env.pickArea(tab.id))) await failed(env, new Error(NO_AREA));
    return;
  }
  let built: Built;
  try {
    const { lastTarget } = await loadSettings(env.storage);
    built = await requestFromMenu(click, tab, env.read, lastTarget);
  } catch (error) {
    return failed(env, error);
  }
  return keepAndSend(env, makeClip(built, click.menuItemId === "kasten-page"));
}

/** Takes the picture of the box a person has drawn in `tab`, and sends it to where the last capture went. */
export async function onArea(env: BackgroundEnv, area: Area, tab: Tab | undefined): Promise<void> {
  let built: Built;
  try {
    const { lastTarget } = await loadSettings(env.storage);
    built = buildPicture(await env.crop(await env.shoot(tab?.windowId), area, MOST_PICTURE), tab, lastTarget);
  } catch (error) {
    return failed(env, error);
  }
  return keepAndSend(env, makeClip(built));
}

/** Counts what the button has said: the clock of an earlier tick takes nothing off that came after it. */
let marks = 0;

/** A tick for a moment, then how many wait. A mark stays until the popup, which says what went wrong, is opened, or until the next send. */
function say(env: BackgroundEnv, ok: boolean): void {
  const mine = ++marks;
  env.badge(ok ? "✓" : "!", ok ? "good" : "bad");
  if (ok) env.later(() => void (mine === marks && showWaiting(env)), BADGE_MS);
}

/** Nothing could be made of what was asked for: the popup says why. */
async function failed(env: BackgroundEnv, error: unknown): Promise<void> {
  await tell(env.storage, crypto.randomUUID(), false, words(error));
  say(env, false);
}

async function keepAndSend(env: BackgroundEnv, clip: Clip): Promise<void> {
  if (await keepClip(env.storage, clip)) {
    const outcome = (await inTurn(() => sendWaiting(env)))[clip.id];
    // One that waits is counted on the button; the popup lists it, with why.
    return !outcome || outcome.kind === "waits" ? showWaiting(env) : say(env, outcome.kind === "sent");
  }
  // There is no room to keep it: it goes now, or not at all.
  const outcome = await sendClip(env, clip);
  const sent = outcome.kind === "sent";
  await tell(env.storage, clip.id, sent, sent ? outcome.text : outcome.kind === "waits" ? `“${titleOf(clip)}” was not kept. ${FULL}` : `${outcome.text}. Nothing was sent.`);
  say(env, sent);
}
