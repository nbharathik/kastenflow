// Beginning to play an animation where it stands on the canvas. Small, since the canvas and the commands hold it; what plays is loaded
// by `usePlayInPlace` with the first one.

import type { Picture } from "../../../animation/use.ts";
import type { EditorSession } from "../../session/session.ts";
import { playHere } from "../show-step.ts";

/**
 * Selects the animation and makes it live in its place. `asked` is a press on a Play button: it also allows a program this computer has
 * not met. A double click does not, and such a program then shows its own Play.
 */
export async function playInPlace(session: EditorSession, element: Picture, { asked = false } = {}): Promise<void> {
  const { animations } = session.host;
  if (!animations) return;
  const { slideId } = session.state;
  // One that cannot be allowed is played all the same: it says itself what is wrong with it.
  if (asked) await animations.open(element.src).then(({ hash }) => animations.allow(element.src, hash)).catch(() => {});
  if (session.state.slideId !== slideId) return;
  if (session.state.selection.length !== 1 || session.state.selection[0] !== element.id) session.select([element.id]);
  playHere(slideId, element.id);
}
