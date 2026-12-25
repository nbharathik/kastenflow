// The screen a slide show fills in the desktop app: the display the person chose ("Present on"), kept for this computer. With two
// displays the app moves the window to the one chosen before it goes full screen, puts the presenter's window on the other, and
// puts everything back afterwards (src-tauri/src/presenter_screen.rs). The window's own full screen is `fullscreen.ts`; either
// may be refused, and the show must look right without it.

import type { PresentScreens, ScreenInfo } from "@kasten-slides/react";
import { invoke } from "@tauri-apps/api/core";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";

import { inWindow } from "./api";
import { fillScreen } from "./fullscreen";

/** Where the choice is kept. A web view's storage belongs to this computer, which is what the choice is for. */
export const PRESENT_ON_KEY = "kasten-present-on";

/** The words of a choice: `auto`, `here`, or `name:<display>`. */
const CHOICE = /^(auto|here|name:.+)$/;

/** The choice for each set of displays, by their names: the projector of the seminar room and the screen at home are each known again. */
const BY_DISPLAYS_KEY = "kasten-present-on-displays";
/** How many sets are kept: the ones used last. */
const MOST_SETS = 20;
/** The displays attached when they were last looked at. */
let attached: string[] = [];

const setOf = (names: readonly string[]): string => [...names].sort().join("\n");

function readSets(): Record<string, string> {
  try {
    const kept = JSON.parse(localStorage.getItem(BY_DISPLAYS_KEY) ?? "{}") as unknown;
    return typeof kept === "object" && kept !== null ? Object.fromEntries(Object.entries(kept).filter(([, choice]) => typeof choice === "string" && CHOICE.test(choice))) : {};
  } catch {
    return {};
  }
}

/** The choice for the displays attached now, else the one made last. */
export function readPresentOn(): string {
  const known = attached.length > 1 ? readSets()[setOf(attached)] : undefined;
  if (known !== undefined) return known;
  try {
    const stored = localStorage.getItem(PRESENT_ON_KEY);
    return stored !== null && CHOICE.test(stored) ? stored : "auto";
  } catch {
    return "auto";
  }
}

export function writePresentOn(choice: string): void {
  if (!CHOICE.test(choice)) return;
  try {
    localStorage.setItem(PRESENT_ON_KEY, choice);
    if (attached.length > 1) {
      const { [setOf(attached)]: _before, ...others } = readSets();
      localStorage.setItem(BY_DISPLAYS_KEY, JSON.stringify(Object.fromEntries([...Object.entries(others).slice(1 - MOST_SETS), [setOf(attached), choice]])));
    }
  } catch {
    // Nothing is remembered; the choice still holds until the app closes.
  }
}

const displays = async (): Promise<string[]> => (attached = (await invoke<string[] | undefined>("present_displays").catch(() => [])) ?? []);
const list = async (): Promise<ScreenInfo[]> => {
  const found = await invoke<ScreenInfo[] | undefined>("present_screens").catch(() => []);
  attached = (found ?? []).map((one) => one.label);
  return found ?? [];
};

/** The show was moved while it ran: the next one on these displays starts where this one was put. */
async function rememberPlace(): Promise<void> {
  const here = (await list()).find((one) => one.current);
  if (here) writePresentOn(`name:${here.label}`);
}

/** What the slideshow options offer: the displays attached now, and the choice. */
export const presentScreens: PresentScreens = {
  displays,
  chosen: readPresentOn,
  choose: writePresentOn,
  list,
  // A running show moves to another display; the page is not reloaded, so the slide, the step and the timer stay.
  swap: () => invoke<void>("present_move", { target: "swap" }).then(rememberPlace, () => {}),
  moveTo: (label: string) => invoke<void>("present_move", { target: `name:${label}` }).then(rememberPlace, () => {}),
  // Screen moves and the numbers shown on each screen are conveniences; the talk goes on where it is.
  identify: () => invoke<void>("present_identify").catch(() => {}),
};

const none = (): void => {};

/** How long the window's changes of scale are left to settle before the display is looked at. */
const SCALE_SETTLE = 150;

/** The window is full screen and as large as the display it is on (a pixel or two off is the system's rounding). */
async function fillsItsDisplay(win: ReturnType<typeof getCurrentWindow>): Promise<boolean> {
  const [size, monitor] = await Promise.all([win.outerSize?.(), currentMonitor().catch(() => null)]);
  if (!size || !monitor) return false;
  return Math.abs(size.width - monitor.size.width) <= 2 && Math.abs(size.height - monitor.size.height) <= 2;
}

/**
 * The window's display or scale changed: the app looks again (and fills the display itself when it had to move the show). When it
 * did not, and the window is full screen on a display it does not fill (stale bounds), full screen is taken again. A window that
 * is not full screen (the person pressed F) or already fills its display is left as it is: no flicker.
 */
async function fillAgain(): Promise<void> {
  try {
    const win = getCurrentWindow();
    const moved = await invoke<boolean | undefined>("present_check").catch(() => false);
    if (moved === true) return;
    const full = await win.isFullscreen?.();
    if (full === false) return;
    if (full === true && (await fillsItsDisplay(win))) return;
    await win.setFullscreen(false);
    await win.setFullscreen(true);
  } catch {
    // The window keeps what it has.
  }
}

/** What the F key does in a show: the window's full screen on or off, on the display the show is on. The show is not ended or moved. */
export async function flipShowScreen(): Promise<void> {
  if (!inWindow()) return;
  const win = getCurrentWindow();
  await win.setFullscreen(!(await win.isFullscreen()));
}

/**
 * Fills the screen for a show: on the display chosen. Resolves to what gives it all back (the window to where it was, and the
 * presenter's window with it); `onLeft` is called when the person leaves full screen another way.
 */
export async function fillShowScreen(onLeft: () => void): Promise<() => void> {
  if (!inWindow()) return fillScreen(onLeft);
  // The window goes to the display first (the app leaves full screen, moves it and waits for it to land): a window that is full
  // screen on one display stays there.
  await displays();
  await invoke("present_enter", { choice: readPresentOn() }).catch(none);
  const back = await fillScreen(onLeft);
  // A display that is plugged in or out, or one with another scale, changes the window's: a show left on a display that is gone comes
  // back to the main one (the app decides), then the display the window is on now is filled. One move sends several changes
  // (the size, then the scale), so they are looked at once, when they have settled.
  let rescale = 0;
  const stop = await getCurrentWindow()
    .onScaleChanged(() => {
      window.clearTimeout(rescale);
      rescale = window.setTimeout(() => void fillAgain(), SCALE_SETTLE);
    })
    .catch(() => none);
  // A window that was left off every display (the one it was on was unplugged) is moved by the system: look again once it settles.
  let settle = 0;
  const stopMoved = await Promise.resolve(getCurrentWindow().onMoved?.(() => {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => void invoke("present_check").catch(none), 400);
  })).catch(() => none);
  return () => {
    window.clearTimeout(rescale);
    window.clearTimeout(settle);
    stopMoved?.();
    stop();
    back();
    void invoke("present_leave").catch(none);
  };
}
