// Changes to a project's saved views from outside its open overview: a view
// added from the row of tabs on the project's page. Written as the overview
// writes them, one change with one Undo.

import type { NoteMeta, TagView } from "../../../lib/vault/types";
import { writeProps } from "../../calendar/write";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import type { Say } from "../../workspace/undo";
import { openProjectTab, tableTab } from "../overview/open";
import { addTable, MAX_TABLES, newTable, overviewProp, readOverview, removeTable, viewNamed, type Overview } from "../overview/overview";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Changes the project's views as its page has them now. False when it was refused, which is said. */
export async function changeViews(path: string, change: (now: Overview) => Overview, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client, notes, noteChanged } = useWorkspace.getState();
  const page = noteAt(notes, path);
  if (!client || !page) return false;
  try {
    const saved = await writeProps(client, page.path, { overview: overviewProp(change(readOverview(page.props))) });
    noteChanged(saved.meta);
    return true;
  } catch (err) {
    say(`The project's views could not be saved: ${message(err)}`, "failed");
    return false;
  }
}

/** Adds a view called `name` (or the next free name) and shows it. */
export async function addView(project: NoteMeta, name: string, view: Partial<TagView>): Promise<void> {
  const { notes, toast } = useWorkspace.getState();
  const before = readOverview((noteAt(notes, project.path) ?? project).props);
  if (before.tables.length >= MAX_TABLES) return toast(`A project keeps up to ${MAX_TABLES} views of its own. Delete one first.`);
  const made = newTable(before, name, view);
  if (!(await changeViews(project.path, (now) => addTable(now, made)))) return;
  openProjectTab(project, tableTab(made.name));
  toast(`Added the view “${made.name}”`, {
    label: "Undo",
    run: (say) => changeViews(project.path, (now) => removeTable(now, made.name), say),
    fits: () => viewNamed(readOverview(noteAt(useWorkspace.getState().notes, project.path)?.props), made.name) !== null,
  });
}
