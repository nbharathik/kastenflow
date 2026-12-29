import type { DeckEngine, Theme } from "@kasten-slides/wasm";

import type { Patch } from "../session/elements.ts";
import type { EditorSession } from "../session/session.ts";

/** The id slides-core gives the deck's logo among the theme's master elements. */
const LOGO_ID = "master-logo";

type Operation = Parameters<DeckEngine["applyBatch"]>[0][number];

/** The step of undo the open theme dialog is making in each deck: the revision its last change made, or none yet. */
const steps = new WeakMap<EditorSession, { revision: number | null }>();

/** The theme dialog opened: what it changes from now on is one step of undo. Returns how to end the step, when it closes. */
export function beginLook(session: EditorSession): () => void {
  const step = { revision: null };
  steps.set(session, step);
  return () => {
    if (steps.get(session) === step) steps.delete(session);
  };
}

/** Whether the open dialog has changed something, and nothing else was done since: one undo takes all of it back. */
export const lookChanged = (session: EditorSession): boolean => steps.get(session)?.revision === session.state.revision;

/** One change of how the deck looks. While the theme dialog is open it joins the change before it; elsewhere it is a step of its own. */
export function changeLook(session: EditorSession, operation: Operation): void {
  const step = steps.get(session);
  if (step && step.revision === session.state.revision) session.run(() => session.core.applyIntoLast(operation[0], operation[1] as never));
  // A step made of a batch covers the whole deck, so that what follows (a footer after a colour) can join it.
  else if (step) session.run(() => session.core.applyBatch([operation]));
  else session.run(() => session.core.apply(operation[0], operation[1] as never));
  if (step) step.revision = session.state.revision;
}

/** A change to the deck's own theme (a merge patch). */
export function editTheme(session: EditorSession, patch: Patch): void {
  changeLook(session, ["edit_theme", { patch }]);
}

/** The picture of the deck's logo, if it has one. */
export function logoOf(theme: Theme): string | null {
  const logo = theme.master?.find((element) => element.id === LOGO_ID && element.type === "image");
  return logo?.type === "image" && logo.src !== "" ? logo.src : null;
}

/** Sets the logo; an empty path takes it away. Only ever asked to take away a logo that is there, since asking otherwise would add an empty one. */
export function setLogo(session: EditorSession, src: string): void {
  changeLook(session, ["set_logo", { src }]);
}
