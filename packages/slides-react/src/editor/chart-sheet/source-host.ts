// What the numbers beside a chart need of the host to take them from the pages that carry a tag.

/** A table as it reads: its column names, and a cell of text for each column of each row. */
export interface SourceTable {
  columns: string[];
  rows: string[][];
}

export interface ChartTagsHost {
  /** The tags that pages carry, with how many pages have each, most used first. */
  list(): Promise<{ tag: string; count: number }[]>;
  /** The pages with a tag as a table: a row for each page, its title in the first column and its properties in the others. Null when no page has the tag. */
  read(tag: string): Promise<SourceTable | null>;
  /** The numbers a chart view of the tag draws: a row for each group. Null when the tag has no such view any more. */
  readView?(tag: string, view: string): Promise<SourceTable | null>;
}
