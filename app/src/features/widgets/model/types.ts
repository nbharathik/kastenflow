// A widget as the app holds it: the parts it is made of, read from the lines
// of its fenced block (docs/widgets.md). The lines stay the truth: a change is
// made to them, and only the bytes of the value that changed are other ones.

/** Where a part is: the way down from the first part, by the number of each child from 0. The first part is `[]`. */
export type PartPath = readonly number[];

export interface Setting {
  /** The setting's name in small letters. */
  key: string;
  /** The rest of the line, without the spaces round it. */
  value: string;
}

export interface Part {
  /** The kind in small letters, whether it is known or not. */
  kind: string;
  title: string;
  settings: readonly Setting[];
  parts: readonly Part[];
  path: PartPath;
}

/** Something wrong with a widget, said so that a person can put it right. */
export interface Problem {
  /** `refuse`: it cannot be drawn. `note`: drawn without it. */
  level: "refuse" | "note";
  text: string;
  /** The line of the block, from 0. */
  line: number;
}

/** What stands behind a name in a sum. */
export type Value = number | string | boolean | null | readonly Value[];

/** A change of one part: a value, several (a line for each), or null to take the setting out. `title` changes the title. */
export type Changes = Readonly<Record<string, string | readonly string[] | null>>;
