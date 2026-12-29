// Apart from the rest of the mind maps (map-sync.ts), which a page's bar does not need.

/** What names a page in its map's source: its id, else its path. */
export const mapKey = (note: { id: string | null; path: string }): string => note.id || note.path;
