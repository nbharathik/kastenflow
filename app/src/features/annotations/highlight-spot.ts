// Asks for a page to be shown at one of its highlights: the strip on a
// highlight's card, a highlight picked in the Highlights view, a link. A page
// in view takes the request at once; one about to open takes it when it is
// there. The PDF reader's requests are in sources/highlight-request.ts.

import { useEffect, useRef } from "react";

import { useWorkspace, type OpenHow } from "../workspace/store";

/** A place in a page: one of its highlights. */
export interface PageSpot {
  /** The page's path. */
  note: string;
  /** The highlight's id. */
  highlight: string;
}

type Take = (spot: PageSpot) => boolean;

let pending: PageSpot | null = null;
const pages = new Set<Take>();

/** Opens the page at `note` and shows the words of highlight `id`. */
export function showTextHighlight(note: string, id: string, how?: OpenHow): void {
  const spot = { note, highlight: id };
  useWorkspace.getState().openPath(note, how);
  pending = [...pages].some((take) => take(spot)) ? null : spot;
}

/** The page at `note` takes what is asked of it: the request waiting, then each new one. */
export function useTextHighlightRequests(note: string, onShow: (id: string) => void): void {
  const handler = useRef(onShow);
  useEffect(() => {
    handler.current = onShow;
  }, [onShow]);
  useEffect(() => {
    const take: Take = (spot) => {
      if (spot.note !== note) return false;
      handler.current(spot.highlight);
      return true;
    };
    if (pending && take(pending)) pending = null;
    pages.add(take);
    return () => {
      pages.delete(take);
    };
  }, [note]);
}
