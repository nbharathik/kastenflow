// Closing an editor that saves a file of its own (a diagram, a LaTeX document).
// It is gone from the screen when its last save answers, so a save that fails
// has nowhere to say so but here.

import { useWorkspace } from "../store";
import type { OpenWriter } from "./open-page";

/** Forgets an editor that is closing and saves what waits in it; says when that could not be saved, with a way to try again. */
export async function leaveEditor(writer: OpenWriter, forget: () => void): Promise<void> {
  forget();
  // The editor keeps what a failed save left, which is what is looked at here.
  await writer.flush().catch(() => {});
  if (!writer.unsaved()) return;
  useWorkspace.getState().toast(`“${writer.file().title}” could not be saved`, { label: "Try again", run: () => void leaveEditor(writer, () => {}) });
}
