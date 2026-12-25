// What makes a file a page: its ending. KastenFlow names its own pages `.md`;
// a folder from somewhere else can also hold `.markdown` files and endings in
// capitals. The core knows them the same way (kasten-core, note_name.rs).

const ENDING = /\.(md|markdown)$/i;

/** Whether `path` names a page by its ending. */
export const isPagePath = (path: string): boolean => ENDING.test(path);

/** `path` without the ending of a page. */
export const withoutPageEnding = (path: string): string => path.replace(ENDING, "");
