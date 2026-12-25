// What a notice is, and which ones stay. Something that worked goes by itself;
// something that went wrong stays until it is closed. At most three show, and
// the last twenty can be read again from the status bar.

import { create } from "zustand";

import type { UndoAction } from "./undo";

/** A notice's button. */
export interface PlainAction {
  label: string;
  run: () => unknown;
  /** The step of the window's undo that it already is. */
  step?: number;
}
/** "Undo", which is also a step of the window's undo (undo.ts): it says whether it worked, and may say when it no longer fits. */
export interface UndoNotice extends UndoAction {
  label: "Undo";
  step?: undefined;
}
export type NoticeAction = PlainAction | UndoNotice;

/** The rest of a notice: `"failed"` for something that went wrong, an action, or both with what lies behind them. */
export interface NoticeMore {
  /** Something went wrong: it stays until it is closed, and is read out at once. */
  failed?: boolean;
  action?: NoticeAction;
  /** A second button, before the first: "Open", beside an Undo. */
  also?: PlainAction;
  /** Something still going on: it stays until it is taken away (`dismiss`), and its words may change while it does. */
  busy?: boolean;
  /** Tries the failed thing once more ("Try again"). */
  again?: () => unknown;
  /** The whole reason, when it is too long for a notice ("Details"). */
  details?: string;
  /** Goes to what was made elsewhere: a button "Open" beside the action. */
  open?: () => void;
  /** The files it says could not be saved: it goes by itself once they are (page/save-notice.ts). */
  unsaved?: readonly string[];
}
export type NoticeHow = "failed" | NoticeAction | NoticeMore;

/** Holds a button called "Undo" to saying whether it worked: as any button it could give back nothing, and then nobody would know. */
export type Answered<H> = H & (H extends { label: "Undo"; step?: undefined } ? UndoNotice : H extends { action: { label: "Undo"; step?: undefined } } ? { action: UndoNotice } : unknown);

export interface Toast {
  id: number;
  text: string;
  /** When it came, in milliseconds since the Unix epoch. */
  at?: number;
  failed?: boolean;
  details?: string;
  open?: () => void;
  unsaved?: readonly string[];
  /** An "Undo" is the button of its step by the time it is shown (store.ts). */
  action?: PlainAction;
  /** Its other button, before that one. */
  also?: PlainAction;
  busy?: boolean;
  /** The step of the window's undo its action takes back. */
  step?: number;
}

export const SHOWN = 3;
export const KEPT = 20;

/** The window's words for a failure all start in one of these ways, so one said without `"failed"` stays too. */
const FAILURE = /^(?:Could not|Couldn't|Something went wrong|Not undone)\b/;

export function noticeOf(id: number, text: string, how: NoticeHow | undefined, at: number): Toast {
  const more: NoticeMore = how === undefined ? {} : how === "failed" ? { failed: true } : "label" in how ? { action: how } : how;
  const { again } = more;
  const action = more.action ?? (again && { label: "Try again", run: again });
  return { id, text, at, ...((more.failed ?? FAILURE.test(text)) ? { failed: true } : {}), ...(more.details ? { details: more.details } : {}), ...(more.also ? { also: more.also } : {}), ...(more.open ? { open: more.open } : {}), ...(more.unsaved ? { unsaved: more.unsaved } : {}), ...(action ? { action: action as PlainAction } : {}), ...(more.busy ? { busy: true } : {}), ...(more.action?.step === undefined ? {} : { step: more.action.step }) };
}

/** The notices on show with `next` added. A failure said again takes the place of the first time. Past three, the oldest
 * that only said something goes first, then the oldest failure (the list in the status bar still has it), and one with an
 * Undo or of something still going on last. */
export function withNotice(shown: readonly Toast[], next: Toast): { shown: Toast[]; pushedOut: Toast[] } {
  const kept = next.failed ? shown.filter((t) => !(t.failed && t.text === next.text)) : [...shown];
  const pushedOut: Toast[] = [];
  while (kept.length >= SHOWN) {
    const undo = (t: Toast) => t.busy || t.step !== undefined || t.action?.label === "Undo";
    const goes = kept.find((t) => !t.failed && !undo(t)) ?? kept.find((t) => !undo(t)) ?? kept[0]!;
    kept.splice(kept.indexOf(goes), 1);
    pushedOut.push(goes);
  }
  return { shown: [...kept, next], pushedOut };
}

interface NoticeLog {
  /** The latest last. */
  list: Toast[];
  /** A failure went before it was closed, and the list was not opened since. */
  missed: boolean;
  /** The list is open (from the status bar, or by the palette's command). */
  open: boolean;
}

export const useNoticeLog = create<NoticeLog>()(() => ({ list: [], missed: false, open: false }));

/** Keeps a notice for reading again; the same failure twice is kept once, with its latest time. */
export const keepNotice = (notice: Toast): void =>
  useNoticeLog.setState((s) => ({ list: [...s.list.filter((t) => !(notice.failed && t.failed && t.text === notice.text)), notice].slice(-KEPT) }));

export const showNotices = (open: boolean): void => useNoticeLog.setState(open ? { open, missed: false } : { open });
