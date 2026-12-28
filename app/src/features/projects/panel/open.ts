// Opening a project's overview in one of its four places: the Project tab of
// the page's panel, a side peek, the top of the project's own page, or full
// size. Without a place asked for, the setting says which.

import { useShell } from "../../../lib/store";
import type { NoteMeta } from "../../../lib/vault/types";
import { usePanel } from "../../panel/panel-store";
import { usePeek } from "../../peek/store";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace, type OpenHow } from "../../workspace/store";
import { titleOf } from "../../workspace/names";
import { noteAt, treeOf } from "../../workspace/tree";
import { projectHome } from "../home";
import { foldHome } from "../home-fold";
import { currentProject, openOverview, openProjectTab } from "../overview/open";
import { useProjectSide } from "./side";
import type { ProjectPlace } from "./where";

/** The page of the project `note` is in; undefined for a page outside projects. It asks an index, as every page's panel does on each change. */
export const projectOf = (notes: readonly NoteMeta[], note: Pick<NoteMeta, "project">): NoteMeta | undefined => (note.project ? treeOf(notes).projects.find((p) => p.project === note.project) : undefined);

/** Opens the overview of `project` in `where`. */
export function openProjectIn(project: Pick<NoteMeta, "path">, where: ProjectPlace, how: OpenHow = "here"): void {
  const { place, notes, openPath, toast } = useWorkspace.getState();
  if (where !== "side") useProjectSide.getState().close();
  if (where === "full") return openOverview(project, how);
  if (where === "side") {
    usePeek.getState().close();
    return useProjectSide.setState({ path: project.path });
  }
  if (where === "panel") {
    // A page of the project keeps its place: the panel opens beside it.
    if (how !== "here" || place.view !== "page" || currentProject(place, notes)?.path !== project.path) openPath(project.path, how);
    const pane = useWorkspace.getState().layout.focus;
    usePanel.getState().setTab(pane, "project");
    return useShell.getState().openPanel(pane);
  }
  openPath(project.path, how);
  const page = noteAt(notes, project.path);
  if (!page) return;
  if (page.project) foldHome(page.project, false);
  const home = projectHome(page.props);
  if (home.shown) return;
  toast(`“${titleOf(page)}” does not show its overview on its page`, {
    label: "Show it",
    run: () => void import("../home-actions").then((m) => m.saveHome(page, { ...home, shown: true })),
  });
}

/** Opens the overview where the setting says. */
export const openProject = (project: Pick<NoteMeta, "path">, how?: OpenHow): void => openProjectIn(project, usePrefs.getState().projectOverview, how);

/** The project the person is in, for the palette's commands; without one a notice says so. */
function projectHere(): NoteMeta | undefined {
  const { place, notes, toast } = useWorkspace.getState();
  const project = currentProject(place, notes);
  if (!project) toast("Open a page of a project first.");
  return project;
}

/** The palette's commands: the overview of the project the person is in. */
export function openProjectHere(where: ProjectPlace = usePrefs.getState().projectOverview): void {
  const project = projectHere();
  if (project) openProjectIn(project, where);
}

/** Today in the journal of the project the person is in. */
export function openProjectJournalHere(): void {
  const project = projectHere();
  if (project) openProjectTab(project, "journal");
}
