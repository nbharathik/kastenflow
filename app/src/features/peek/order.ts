// The list a peek stands beside: which page comes next and which one before,
// in the list's own order, with its filter and sort. A view says its order
// with `usePeekOrder` (or `useListPeek`, for a list of rows). Where a view
// says nothing, the order is the one its pages are drawn in, read from the
// elements that say what they open (`data-opens`, shell/open-menu).

import { useEffect, useMemo, useRef } from "react";

import { useWorkspace } from "../workspace/store";
import { warmPage } from "./warm";
import { answerBeside, usePeek } from "./store";

type Paths = readonly string[];

/** What the views in front say, the last one asked first. */
const said = new Set<{ paths: Paths }>();

/** Says the order of the pages in a view that is on show. Keep the array while nothing changed (`useMemo`). */
export function usePeekOrder(paths: Paths): void {
  const entry = useRef({ paths });
  entry.current.paths = paths;
  useEffect(() => {
    const mine = entry.current;
    said.add(mine);
    return () => void said.delete(mine);
  }, []);
}

const isShown = (el: HTMLElement) => (typeof el.checkVisibility === "function" ? el.checkVisibility() : true);

/** The pages drawn in the same view as the element that opens `path`, from top to bottom. */
function drawnOrder(path: string): Paths {
  const found = [...document.querySelectorAll<HTMLElement>(`.kasten-pane [data-opens="${CSS.escape(path)}"]`)].find(isShown);
  const view = found?.closest<HTMLElement>(".kasten-pane");
  if (!view) return [];
  return [...new Set([...view.querySelectorAll<HTMLElement>("[data-opens]")].filter(isShown).map((el) => el.dataset.opens!))];
}

export interface PeekOrder {
  paths: Paths;
  at: number;
  /** The view said it, so the count is right; what is only drawn may be a part. */
  whole: boolean;
}

/** The order `path` stands in, if it is a row of a list on show. */
export function orderOf(path: string | null): PeekOrder | null {
  if (path === null) return null;
  for (const { paths } of [...said].reverse()) {
    const at = paths.indexOf(path);
    if (at >= 0) return { paths, at, whole: true };
  }
  const paths = drawnOrder(path);
  const at = paths.indexOf(path);
  return at >= 0 ? { paths, at, whole: false } : null;
}

/** Whether `path` is a row of the list the open peek stands beside. */
const inList = (path: string): boolean => orderOf(usePeek.getState().row)?.paths.includes(path) ?? false;
answerBeside(inList);

/** The page `step` rows on in the list beside, or null at its end. */
export function besideAt(step: number): string | null {
  const order = orderOf(usePeek.getState().row);
  return order ? (order.paths[order.at + step] ?? null) : null;
}

/** Shows the next (1) or the previous (-1) page of the list in the open peek. False when there is none. */
export function peekStep(step: 1 | -1): boolean {
  const to = besideAt(step);
  if (to === null) return false;
  usePeek.getState().open(to, undefined, { along: true });
  return true;
}

/** The same from its key, which says what is missing while no page is open beside. */
export function stepFromKey(step: 1 | -1): void {
  if (usePeek.getState().peek) peekStep(step);
  else useWorkspace.getState().toast("Open a page beside a list first");
}

/** What a list of rows needs to open beside: spread the result into `useListKeys`. `pathOf` where a row's id is not its page's path (null: it has none). Give the same function on every draw. */
export function useListPeek(rows: Paths, pathOf?: (id: string) => string | null) {
  const paths = useMemo(() => (pathOf ? rows.map((id) => pathOf(id)).filter((path) => path !== null) : rows), [rows, pathOf]);
  usePeekOrder(paths);
  const row = usePeek((s) => (s.peek?.mode === "side" ? s.row : null));
  const peek = useMemo(() => (row === null ? null : pathOf ? (rows.find((id) => pathOf(id) === row) ?? null) : rows.includes(row) ? row : null), [row, rows, pathOf]);
  return useMemo(() => {
    return {
      peek,
      onPeek: (id: string | null) => {
        if (id === null) return usePeek.getState().close();
        const path = pathOf ? pathOf(id) : id;
        if (path) useWorkspace.getState().openPath(path, "peek-side");
      },
      prefetch: (id: string) => {
        const path = pathOf ? pathOf(id) : id;
        return path ? warmPage(path) : undefined;
      },
    };
  }, [peek, pathOf]);
}
