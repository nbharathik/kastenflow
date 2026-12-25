// How tall the notes are and whether they are open, and that the person's choice is remembered.

import { NOTES_OPEN_KEY, readFlag, writeFlag } from "../ui-prefs.ts";

export const MIN_HEIGHT = 60;
export const MAX_HEIGHT = 320;
export const DEFAULT_HEIGHT = 112;

const KEY = "ks-notes-height";

export const clampHeight = (height: number): number => Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(height)));

const storedHeight = (): number => {
  try {
    return Number(localStorage.getItem(KEY));
  } catch {
    return 0;
  }
};

/** The height last chosen, or the usual one. Browser storage can be missing or refuse, and then nothing is remembered. */
export function readHeight(): number {
  const height = storedHeight();
  return Number.isFinite(height) && height > 0 ? clampHeight(height) : DEFAULT_HEIGHT;
}

export function saveHeight(height: number): void {
  try {
    localStorage.setItem(KEY, String(clampHeight(height)));
  } catch {
    // A private window, or site data that is blocked: the height just is not remembered.
  }
}

/** Whether the notes start open: as they were left, else folded. Before that was remembered they were always open, so whoever had set their height keeps them so. */
export const readNotesOpen = (): boolean => readFlag(NOTES_OPEN_KEY, storedHeight() > 0);

export const saveNotesOpen = (open: boolean): void => writeFlag(NOTES_OPEN_KEY, open);
