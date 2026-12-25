// What the box of Ctrl+K lists, between the files that find the rows
// (rows/) and the window that draws them.

import type { Span } from "../../../../lib/vault/search-types";
import type { OpenHow } from "../../store";

/** Something else that can be done with a row: Tab lists them. */
export interface PaletteAction {
  id: string;
  label: string;
  icon: string;
  /** The person's key for it, as shown. */
  hint?: string;
  run(): void;
}

export interface PaletteRow {
  /** Stays the same while more is found, so the chosen row stays chosen. */
  key: string;
  icon: string;
  label: string;
  /** The letters of the label that were typed. */
  marks?: Span[];
  /** Words after the label, in grey: where it lives, or the words round the hit. */
  detail?: string;
  detailMarks?: Span[];
  /** A short fact at the right, such as "yesterday". */
  fact?: string;
  /** The person's key for it, as shown. */
  hint?: string;
  /** The file a preview beside the list can show. */
  path?: string;
  /** Extra words for screen readers and the tooltip. */
  title?: string;
  /** The box stays open: the row shows more in it. */
  stay?: boolean;
  /** Choosing it puts these words in the box, which stays open and looks for them. `run` has nothing to do then. */
  fill?: string;
  /** Not to be kept among the recent searches. */
  quiet?: boolean;
  actions?(): PaletteAction[];
  /** Pages open where `how` says. */
  run(how: OpenHow): void;
}

export interface PaletteGroup {
  id: string;
  /** The small grey name above it; none for a single row that needs none. */
  name: string | null;
  rows: PaletteRow[];
}
