// What a link to a live view means (`[[Trip#view:Board]]`, `[[#view:Today]]`): for the page that draws it, and for a page that is exported.

import type { NoteMeta } from "../../../lib/vault/types";
import { partNamed, type HomePartDef } from "../../home/parts";
import { isHomePath } from "../../workspace/home-page";
import { projectPageOf } from "./open";
import { readOverview, viewNamed } from "./overview";

/** The list of a project's tasks and to-dos, which is a view by name only: there is nothing of it to save. */
export const isTaskList = (name: string): boolean => name.trim().toLowerCase() === "tasks";

const hasView = (project: NoteMeta, name: string): boolean => isTaskList(name) || viewNamed(readOverview(project.props), name) !== null;

/** The part of Home a link means, or null. `on` is the page it names; where it names none (`named` is false) the page it stands on.
 * On the page that is Home its parts come first; a project has its own views of such a name first, and in a link to the project nothing else. */
export function partMeant(notes: readonly NoteMeta[], on: NoteMeta | undefined, named: boolean, name: string): HomePartDef | null {
  const found = partNamed(name);
  if (!found || isHomePath(notes, on?.path)) return found;
  const project = projectPageOf(notes, on);
  return !project || (!named && !hasView(project, name)) ? found : null;
}
