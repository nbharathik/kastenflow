import { cropMode } from "../aids/crop-mode.ts";
import type { EditorState } from "../session/types.ts";
import type { Command } from "./types.ts";

/** The one picture selected that can be cropped: on the slide itself (not inside a group), with a picture in it, and not locked. */
export function croppable(state: EditorState): string | null {
  if (state.selection.length !== 1 || state.editing !== null) return null;
  const slide = state.deck.slides.find((s) => s.id === state.slideId);
  const element = slide?.elements.find((e) => e.id === state.selection[0]);
  return element?.type === "image" && !element.locked && element.src.trim() !== "" ? element.id : null;
}

/** Crop the selected picture: handles appear on its edges. The button, the right click and a double click all come here. */
export const cropCommands: Command[] = [
  {
    id: "edit.crop",
    label: "Crop picture",
    icon: "crop",
    enabled: (state) => croppable(state) !== null,
    run: ({ session }) => cropMode.set(croppable(session.state)),
  },
];
