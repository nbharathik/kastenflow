// The picture choice of an empty picture slot: a click on the slot, or Enter with it selected, opens the images drawer for it. What is picked
// or added there goes in the slot, and the drawer closes again.

import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { isEmptyPlaceholder } from "../canvas/empty.ts";

/** Whether the element is a picture slot that waits for a picture. */
export function isPictureSlot(session: EditorSession, id: string | null | undefined): boolean {
  const element = session.scope.find((e) => e.id === id);
  return element?.type === "image" && !element.locked && isEmptyPlaceholder(element);
}

/** Selects the slot and opens the images for it. Answers whether `id` is an empty picture slot. */
export function choosePicture(session: EditorSession, ui: EditorUi, id: string | null | undefined): boolean {
  if (!id || !isPictureSlot(session, id)) return false;
  session.select([id]);
  ui.openGalleryFor(id);
  return true;
}
