// A new page inside another one: the same from the sidebar, the page's own
// menu and the palette. It opens empty, and its first word makes it.

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../store";

type Holder = Pick<NoteMeta, "kind" | "path" | "project">;

/** What the menus call it. */
export const addPageLabel = (note: Holder): string => (note.kind === "project" ? "Add a page" : "Add a sub-page");

/** Opens an empty page in the project `note`, or as a sub-page of it. */
export function addPageIn(note: Holder): void {
  useWorkspace.getState().newPage(note.kind === "project" ? { project: note.project } : { parent: note.path });
}
