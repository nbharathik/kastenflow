// "Tidy this project…" and "Organise with AI…" in a project's menus: its page
// menu, its card in the hub and its row in the sidebar; and the project the
// palette means. Tidying goes by rules on this computer, without any AI.

import type { NoteMeta } from "../../lib/vault/types";
import type { MenuItem } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import { currentProject } from "../projects/overview/open";
import { useWorkspace } from "../workspace/store";
import { useOrganise } from "./request";

/** The dialog with what the rules found in the project. */
export function tidyProject(note: Pick<NoteMeta, "project">): void {
  if (note.project) useOrganise.getState().open({ project: note.project, mode: "tidy" });
}

/** A new chat that asks the assistant for one plan. The chat's code loads when it is asked. */
export const organiseWithAi = (note: NoteMeta): Promise<void> => import("./ask-organise").then((m) => m.askToOrganise(note));

/** Both rows for the project whose page is `note`. */
export function organiseItems(note: NoteMeta): MenuItem[] {
  if (!note.project) return [];
  return [
    { label: "Tidy this project…", icon: <Icon name="list-ordered" className="size-4" />, onSelect: () => tidyProject(note) },
    { label: "Organise with AI…", icon: <Icon name="sparkle" className="size-4" />, onSelect: () => void organiseWithAi(note) },
  ];
}

/** The project the palette means: the one of the page or overview in front. */
export function projectInFront(): NoteMeta | undefined {
  const { place, notes } = useWorkspace.getState();
  return currentProject(place, notes);
}
