// Quitting or restarting while something is not saved: what the person is
// asked, and what the desktop app hears of the answer (src-tauri/src/closing).
// The question itself is LeaveQuestion.tsx.

import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

import { placeOf, returnTo, type Place } from "../../../ui/place";
import { mayLeave, somethingWorks } from "../before-close";
import { allWritten, writeWaiting, type Written } from "./before-exit";

/** What follows once the page has written. */
export type Follows = "hide" | "quit" | "restart";

type Says = "writing" | "written" | "unsaved" | "go" | "stay";
// Unheard, the page counts as one that does not answer: after a few seconds the app goes ahead without it.
const say = (says: Says) => void invoke("closing_answer", { says }).catch(() => {});

export interface Leaving {
  then: "quit" | "restart";
  written: Written;
  /** It is being tried again now. */
  trying: boolean;
  /** How often trying again did not help. */
  tries: number;
}

export const useLeaving = create<{ asked: Leaving | null }>(() => ({ asked: null }));

/** What the last write left, for the question, and where the keyboard was before it. */
let last: { written: Written; place: Place } | null = null;

/** Has the pages in windows of their own write and close, then writes what waits here: what could not be saved in any of them. */
async function writeEverywhere(): Promise<Written> {
  // Without an answer, they write as they are closed with the app.
  const left = (await invoke<string[] | undefined>("close_page_windows").catch(() => [])) ?? [];
  const here = await writeWaiting();
  return { ...here, files: [...here.files, ...left.map((path) => ({ path, title: path.slice(path.lastIndexOf("/") + 1).replace(/\.[a-z]+$/, "") }))] };
}

/** Writes what waits before the window hides or the app goes, and says how that went. */
export async function beforeClosing(then: Follows): Promise<void> {
  say("writing");
  let place: Place = [];
  // A field that saves as it is left (a title, a property) does so now. A window that is only hidden keeps its cursor.
  if (then !== "hide" && document.activeElement instanceof HTMLElement) {
    place = placeOf(document.activeElement);
    document.activeElement.blur();
  }
  const written = await (then === "hide" ? writeWaiting() : writeEverywhere());
  last = { written, place };
  // Something at work is asked about as well, in the window the app brings forward for it.
  const stop = !allWritten(written) || (then !== "hide" && (await somethingWorks()));
  say(stop ? "unsaved" : "written");
}

/** The app has brought the window forward: asks about what still works, then what to do about what is not saved. */
export async function askToLeave(then: "quit" | "restart"): Promise<void> {
  if (!last) return;
  if (!(await mayLeave())) return stay();
  if (allWritten(last.written)) leave("go");
  else useLeaving.setState({ asked: { then, written: last.written, trying: false, tries: 0 } });
}

/** Tries to save it once more; when all of it is saved the app goes. */
export async function tryAgain(): Promise<void> {
  const { asked } = useLeaving.getState();
  if (!asked || asked.trying) return;
  const trying = { ...asked, trying: true };
  useLeaving.setState({ asked: trying });
  const written = await writeEverywhere();
  // Answered another way meanwhile.
  if (useLeaving.getState().asked !== trying) return;
  if (allWritten(written)) leave("written");
  else useLeaving.setState({ asked: { ...asked, written, trying: false, tries: asked.tries + 1 } });
}

function leave(says: Says): void {
  useLeaving.setState({ asked: null });
  say(says);
}

/** Goes without them. */
export const goAnyway = (): void => leave("go");

/** Goes on working, where the keyboard was. */
export function stay(): void {
  leave("stay");
  if (last) returnTo(last.place);
}
