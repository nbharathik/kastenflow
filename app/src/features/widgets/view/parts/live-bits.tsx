// What the parts that show the vault have in common: the quiet line in place
// of what is not there, and the way to all of it.

import type { MouseEvent } from "react";

import { useWorkspace, howFrom, type OpenHow } from "../../../workspace/store";
import { projects } from "../../../workspace/tree";
import { projectNamed } from "../../data/progress";
import type { Question } from "../../data/query";

export const Quiet = ({ children }: { children: string }) => <p className="kasten-w-quiet">{children}</p>;

/** Opens where all of a question's answers are: the page, the tag, the project, or the Tasks view and the Library. */
function openAll(q: Question, how: OpenHow): void {
  const { go, openPath, notes } = useWorkspace.getState();
  if (q.page && "path" in q.page) return openPath(q.page.path, how);
  if (q.tag) return go({ view: "tags", path: `#${q.tag}` }, how);
  const folder = q.show === "pages" && q.project !== null ? projectNamed(notes, q.project, null) : null;
  const project = folder === null ? undefined : projects(notes).find((p) => p.project === folder);
  if (project) return openPath(project.path, how);
  go({ view: q.show === "tasks" ? "tasks" : "library" }, how);
}

/** "12 more" at the foot of a list or a table that shows only the first. */
export function More({ count, question }: { count: number; question: Question }) {
  if (count <= 0) return null;
  return (
    <button type="button" className="kasten-w-more" onClick={(e) => openAll(question, howFrom(e))}>
      {count} more
    </button>
  );
}

/** What a click on a page's name does; with Ctrl or the middle button it opens in a tab, as links do. */
export const opens = (path: string) => ({
  onClick: (e: MouseEvent) => useWorkspace.getState().openPath(path, howFrom(e)),
  onAuxClick: (e: MouseEvent) => {
    if (e.button === 1) useWorkspace.getState().openPath(path, "tab");
  },
});
