// A new page inside another one: the same from the sidebar, the page's own
// menu and the palette. It opens empty, and its first word makes it.

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../store";

type Holder = Pick<NoteMeta, "kind" | "path" | "project">;

/** What the menus call it, of a page and of a project. */
export const ADD_PAGE = "Add a sub-page";

/** Opens an empty page inside `note`. */
export function addPageIn(note: Holder): void {
  useWorkspace.getState().newPage(note.kind === "project" ? { project: note.project } : { parent: note.path });
}
