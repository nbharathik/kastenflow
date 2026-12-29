// What the find bars of pages and PDFs remember between them and between
// sessions: Match case and Whole word, in the browser's storage for this window.

export interface FindOptions {
  /** Capitals must agree. */
  matchCase: boolean;
  /** No letter, digit or underscore beside the match. */
  wholeWord: boolean;
}

export const NO_OPTIONS: FindOptions = { matchCase: false, wholeWord: false };

const KEY = "kasten.find";

export function readFindOptions(): FindOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<FindOptions> | null;
    return { matchCase: saved?.matchCase === true, wholeWord: saved?.wholeWord === true };
  } catch {
    return NO_OPTIONS;
  }
}

export function writeFindOptions(options: FindOptions): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch {
    // Storage can be off; the options last until the window closes.
  }
}
