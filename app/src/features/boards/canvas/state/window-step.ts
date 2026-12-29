// What was done from the board to something that is not on it (a card's note
// went to the trash) is a step of the window's undo, with its notice. The
// board remembers it at its place among its own steps, so that Ctrl+Z on the
// board takes back that, and not the step before it.

import { canUndo, nextSteps, redoStep, undoStep, useUndo } from "../../../workspace/undo";

/** `gone`: it was done already, by its notice, or can no longer be. `failed`: it is there to try again, and the window said why. */
type Came = "done" | "gone" | "failed";

export interface WindowStep {
  undo(): Promise<Came>;
  redo(): Promise<Came>;
}

const undone = (id: number | undefined) => useUndo.getState().undone.some((step) => step.id === id);

/** The window's latest step, just done. */
export function latestWindowStep(): WindowStep | null {
  let id = nextSteps().undo?.id;
  if (id === undefined) return null;
  return {
    async undo() {
      if (id === undefined || !canUndo(id)) return "gone";
      await undoStep(id);
      if (canUndo(id)) return "failed";
      id = nextSteps().redo?.id;
      return "done";
    },
    async redo() {
      if (id === undefined || !undone(id)) return "gone";
      await redoStep(id);
      if (undone(id)) return "failed";
      id = nextSteps().undo?.id;
      return "done";
    },
  };
}
