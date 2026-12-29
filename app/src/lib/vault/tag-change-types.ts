// Changes of a tag that reach every note carrying it: a property or an option
// renamed, a property given another type, the tag itself renamed or made one
// with another. Each has a plan that says what it would do and writes nothing.
// The shapes of kasten-core's `tag_props` and `tag_rename` (serde, camelCase).

import type { DraftRule } from "./draft-rule";
import type { PropDef, TagSchema } from "./tag-types";

/** A tag's properties as they shall be, and what in them is only a new name. */
export interface PropertyChange {
  /** Every property, in order. */
  properties: PropDef[];
  renamed?: { from: string; to: string }[];
  /** Options renamed, by the property's name from now on. */
  options?: { key: string; from: string; to: string }[];
}

/** What happens to one property. */
export interface PropertyEffect {
  key: string;
  /** Its name until now, when it gets another. */
  was: string | null;
  /** It goes; the notes keep their values. */
  removed: boolean;
  /** Its type until now, when it gets another. */
  typeWas: string | null;
  /** The notes that have a value for it, and those whose value is written anew. */
  notes: number;
  changed: number;
  /** The notes whose value the new type cannot hold (it stays as written), and the first of them. */
  unfit: number;
  examples: { path: string; title: string; value: unknown }[];
  /** Notes with another value under the new name already: both stay. */
  clashes: string[];
  /** Notes that another of their tags gives a property of the old name. */
  shared: number;
  goneOptions: { name: string; notes: number }[];
  addedOptions: string[];
}

export interface PropertyReport {
  /** The notes whose files change. */
  notes: number;
  properties: PropertyEffect[];
  views: number;
  formulas: number;
  collections: string[];
  projects: string[];
  smartPages: string[];
  /** The tag as it is afterwards. */
  schema: TagSchema;
  /** The one commit, for Undo; null for a plan, without history and in the browser preview. */
  commit: string | null;
  /** What `undoTagChange` takes it back by, where there is no commit. */
  undo?: string;
}

/** What giving a tag another name does. */
export interface TagRename {
  from: string;
  to: string;
  /** There is a tag called `to` already: the two become one. */
  merging: boolean;
  notes: number;
  templates: number;
  /** Pages that link to the tag's database or show it. */
  pages: number;
  boards: string[];
  collections: string[];
  projects: string[];
  smartPages: string[];
  /** The automations that name the tag. */
  automations: string[];
  /** The tag's own file and where it is afterwards. */
  database: string | null;
  /** What the staying tag gets from the other one. */
  properties: string[];
  views: string[];
  /** Properties both have with different types: the staying tag's holds. */
  differs: string[];
  commit: string | null;
  /** What `undoTagChange` takes it back by, where there is no commit. */
  undo?: string;
}

export interface TagChangeOps {
  /** What `changeTagProperties` would do; nothing is written. */
  planTagProperties(tag: string, change: PropertyChange): Promise<PropertyReport>;
  /** Changes a tag's properties and follows new names and types in every note, view, formula, collection and project table that uses them: one commit, one Undo. */
  changeTagProperties(tag: string, change: PropertyChange): Promise<PropertyReport>;
  /** What `renameTag` would do; nothing is written. */
  planTagRename(from: string, to: string): Promise<TagRename>;
  /** Gives a tag another name everywhere, or makes it one with the tag called that: one commit, one Undo. */
  renameTag(from: string, to: string): Promise<TagRename>;
  /** Takes the last of these changes back in a vault without history: all of it, or nothing when a file changed since. */
  undoTagChange(id: string): Promise<void>;
}

/** What a call about a draft does, for each call of `TagChangeOps`. */
export const TAG_CHANGE_RULES = {
  planTagProperties: "pass",
  changeTagProperties: "pass",
  planTagRename: "pass",
  renameTag: "pass",
  undoTagChange: "pass",
} as const satisfies Record<keyof TagChangeOps, DraftRule>;
