// Where "Put in a view" puts the pages when they are links picked in a page:
// that page, in place of those lines. Everywhere else there is no such place.

import type { EditorView } from "@milkdown/kit/prose/view";
import { createContext } from "react";

import type { PickLine } from "../pages/editor/pick-links/lines";

export interface PutPlaceValue {
  view: EditorView;
  /** The page's path; null while it is none yet. */
  path: string | null;
  /** The picked lines as they stand now. */
  lines(): PickLine[];
  /** The page a line links to. */
  pageOf(line: PickLine): string | null;
}

export const PutPlace = createContext<PutPlaceValue | null>(null);
