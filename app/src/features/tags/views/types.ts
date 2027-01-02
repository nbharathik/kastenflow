// What every view gets from what stands around it: a tag's database, one in a
// page, a project's saved table, or a list of pages somebody picked.

import type { ReactNode } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../../lib/vault/types";

/** More at the foot of a board's column that is not a page. */
export interface ColumnFoot {
  /** How many things it holds, added to the column's count. */
  count: number;
  node: ReactNode;
}

/** Where a view's pages come from, and what can be done with them as a set.
 * A tag gives only `tag`, `schema` and `notes`: its pages are those that carry
 * it. A fixed list of pages says itself how a page joins, leaves and is moved. */
export interface ViewSource {
  /** The tag, as its schema or its notes write it; else a name of the source's
   * own, under which folds, scroll and picks are remembered. */
  tag: string;
  /** The properties the pages have, or null when none are described. */
  schema: TagSchema | null;
  /** The notes it shows, filtered and sorted by the view. */
  notes: NoteMeta[];
  /** All the source's notes in the view's sort order, filters aside: what a table
   * with sub-items finds the parents of matching rows in. Without it, `notes`. */
  pool?: readonly NoteMeta[];
  /** Makes the page "+ New" adds, with these property values, for a source that
   * is not one tag's. Without it, New makes a note carrying the tag. */
  add?(title: string, props?: Record<string, unknown>): Promise<NoteMeta | null>;
  /** What the view is called for screen readers, in place of "Notes tagged #tag". */
  label?: string;
  /** Takes pages out of the source, not out of the vault. Without it, there is no such action. */
  takeOut?(paths: readonly string[]): void;
  /** Keeps the pages in this order, for a source whose order is its own. Without it, a tag's view keeps the order by hand itself. */
  reorder?(paths: readonly string[]): void;
  /** Adds or changes the properties the source describes, for one that is not a tag's. */
  saveProperties?(properties: TagSchema["properties"]): Promise<boolean>;
}

export interface ViewProps extends ViewSource {
  /** The view shown, as saved. */
  view: TagView;
  /** Saves a change to this view (its group, its columns...). */
  onChange(next: TagView): void;
  /** Where "+ New" makes a note: this project folder, else the library. */
  project?: string | null;
  /** Pages are looked for in the view, so a view without any says that none was found. */
  searched?: boolean;
  /** Leaves out the view's own bar, for a view inside a dashboard. */
  bare?: boolean;
  /** It stands in a page: as high as what it shows, and the page is what scrolls it. */
  inPage?: boolean;
  /** More at the foot of a board's columns that is not its pages (to-do lines), by the column's option. Keep it while nothing changed. */
  foot?: ReadonlyMap<string, ColumnFoot>;
}
