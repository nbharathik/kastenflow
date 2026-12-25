// What every view of a tag database gets from the database around it.

import type { ReactNode } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../../lib/vault/types";

export interface ColumnFoot {
  /** How many things it holds, added to the column's count. */
  count: number;
  node: ReactNode;
}

export interface ViewProps {
  /** The tag, as its schema or its notes write it. */
  tag: string;
  /** Its schema, or null for a tag without one. */
  schema: TagSchema | null;
  /** The view shown, as saved. */
  view: TagView;
  /** The notes it shows: the tag's, filtered and sorted by the view. */
  notes: NoteMeta[];
  /** All the tag's notes in the view's sort order, filters aside: what a table
   * with sub-items finds the parents of matching rows in. Without it, `notes`. */
  pool?: readonly NoteMeta[];
  /** Saves a change to this view (its group, its columns...) into the tag's YAML. */
  onChange(next: TagView): void;
  /** Where "+ New" makes a note: this project folder, else the library. */
  project?: string | null;
  /** Leaves out the view's own bar, for a view inside a dashboard. */
  bare?: boolean;
  /** Makes the note "+ New" adds, with these property values, for a view that is not one tag's (a
   * project's); the view lists it once it exists. Without it,
   * New makes a note carrying the tag. */
  add?(title: string, props?: Record<string, unknown>): Promise<NoteMeta | null>;
  /** More at the foot of a board's columns that is not its notes (to-do lines), by the column's option. Keep it while nothing changed. */
  foot?: ReadonlyMap<string, ColumnFoot>;
  /** What the table is called for screen readers, in place of "Notes tagged #tag". */
  label?: string;
}
