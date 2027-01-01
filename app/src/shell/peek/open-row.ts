// The row of the list that is open in the peek: one thin outline, kept in
// view. The outline is one rule in a style sheet of its own that names the
// page, so it holds in every list, for rows drawn later too, and no list is
// drawn again for it.

import { useEffect, useRef } from "react";

import { usePeek } from "../../features/peek/store";
import { focusIsLost } from "../../ui/place";
import { goToPage } from "../parts";
import { isShown } from "../visible-dom";

const rowsOf = (path: string) => `:is(.kasten-pane, .side) [data-opens="${CSS.escape(path)}"]`;

/** The row's element in the pane it is on show in, if it is drawn. */
export const openRowOf = (path: string): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(`.kasten-pane :is([data-opens="${CSS.escape(path)}"], [data-row="${CSS.escape(path)}"])`)].find(isShown) ?? null;

export function useOpenRow(path: string | null): void {
  useEffect(() => {
    if (path === null || typeof CSSStyleSheet !== "function" || !("adoptedStyleSheets" in document)) return;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`${rowsOf(path)} { outline: 1px solid var(--color-accent); outline-offset: -1px; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    // After the list has made room for the peek.
    const frame = requestAnimationFrame(() => openRowOf(path)?.scrollIntoView({ block: "nearest" }));
    return () => {
      cancelAnimationFrame(frame);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
    };
  }, [path]);
}

/** For a peek: once it is closed, the list it was opened from has the keyboard again. What it was opened from may be gone, such as the side peek it was.
 * `closing`: it is closed, and still to be seen on its way out. */
export function useKeysBack(closing = false): void {
  const row = usePeek((s) => s.row);
  const from = useRef(row);
  if (row !== null) from.current = row;
  useEffect(() => {
    if (closing) return;
    return () => {
      const last = from.current;
      if (usePeek.getState().row === null) requestAnimationFrame(() => backToRow(last));
    };
  }, [closing]);
}

/** Gives the keyboard back to the list a peek was opened from, or to the page behind, when what had it went with the peek. */
export function backToRow(path: string | null): void {
  const { activeElement } = document;
  if (path === null || (activeElement && activeElement !== document.body)) return;
  const row = openRowOf(path);
  // A list or a table has the keys itself and points at its row.
  const list = row?.closest<HTMLElement>('[data-list-keys], [role="grid"][tabindex="0"]');
  // A whiteboard has no rows: the board itself has the keys.
  const board = () => [...document.querySelectorAll<HTMLElement>(".kasten-pane .kasten-board")].find(isShown);
  (list ?? row ?? board())?.focus({ preventScroll: true });
  if (focusIsLost()) goToPage(false);
}
