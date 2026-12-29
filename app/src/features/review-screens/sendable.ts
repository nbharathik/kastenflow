// What of a review may go to an AI: its rows without the pages hidden from
// it, and the paths the rest is from, which the app checks once more.

import type { ReviewGroup, ReviewRow } from "./rows";

/** The file a row is about; null for one that names none, such as the Inbox's count. */
function pathOf({ source }: ReviewRow): string | null {
  switch (source.is) {
    case "page":
      return source.page.path;
    case "todo":
      return source.todo.path;
    case "project":
    case "review":
      return source.project.path;
    case "due":
      return source.item.path;
    case "note":
      return source.note.path;
    case "agent":
    case "inbox":
      return null;
  }
}

/** `project`: the folder of the one project the review is of. Its page counts too, so a hidden project's review is not sent at all. */
export function sendable(groups: readonly ReviewGroup[], hidden: ReadonlySet<string>, project?: string): { groups: ReviewGroup[]; from: string[] } {
  // Text that names no page has to say where it is from too, or the app keeps it here: the settings are never hidden.
  const from = new Set([project ? `projects/${project}/_project.md` : ".kasten/config.yaml"]);
  const shown = groups.map((group) => ({
    ...group,
    rows: group.rows.flatMap((row): ReviewRow[] => {
      const { source } = row;
      if (source.is === "agent") {
        const pages = source.pages.filter((page) => !hidden.has(page.path));
        if (pages.length === 0 && source.pages.length > 0) return [];
        for (const page of pages) from.add(page.path);
        return [{ ...row, source: { ...source, pages } }];
      }
      const path = pathOf(row);
      if (path !== null && hidden.has(path)) return [];
      if (path !== null) from.add(path);
      return [row];
    }),
  }));
  return { groups: shown.filter((group) => group.rows.length > 0), from: [...from] };
}
