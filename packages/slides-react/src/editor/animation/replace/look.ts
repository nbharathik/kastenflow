// Which of the two the editor shows where an animation waits for a decision. It is a way of looking, not a part of the deck: it is kept for
// as long as the session is, and a talk or an export asks nothing of it.

import type { Slide } from "@kasten-slides/wasm";

import { type Look, replacementsOn, undecided } from "../../../animation/undecided.ts";
import type { EditorSession } from "../../session/session.ts";

interface Looks {
  /** The animations whose original is looked at; every other is seen itself. */
  originals: ReadonlySet<string>;
  /** The slide last worked out, so that the same slide is the same object. */
  seen: { slide: Slide; originals: ReadonlySet<string>; shown: Slide } | null;
}

const all = new WeakMap<EditorSession, Looks>();

function looksOf(session: EditorSession): Looks {
  let looks = all.get(session);
  if (!looks) all.set(session, (looks = { originals: new Set(), seen: null }));
  return looks;
}

export const lookAt = (session: EditorSession, animation: string): Look => (looksOf(session).originals.has(animation) ? "original" : "animation");

/** Shows the animation or its original. What is selected and not shown any more is let go. */
export function setLook(session: EditorSession, animation: string, look: Look): void {
  const looks = looksOf(session);
  if (lookAt(session, animation) === look) return;
  const originals = new Set(looks.originals);
  if (look === "original") originals.add(animation);
  else originals.delete(animation);
  looks.originals = originals;
  // The views follow the session, so it is what says that something changed.
  session.patch({ selection: [], inside: [], editing: null, cells: null });
}

/** The slide as the canvas draws it and a press finds it: one of the two where an animation waits. The slide itself when none does. */
export function seenSlide(session: EditorSession, slide: Slide = session.slide): Slide {
  if (replacementsOn(slide).length === 0) return slide;
  const looks = looksOf(session);
  if (looks.seen?.slide !== slide || looks.seen.originals !== looks.originals) {
    const { originals } = looks;
    // The clicks stay the slide's own: the steps panel counts them.
    const shown = { ...undecided(slide, (id) => (originals.has(id) ? "original" : "animation")), ...(slide.steps === undefined ? {} : { steps: slide.steps }) };
    looks.seen = { slide, originals, shown };
  }
  return looks.seen.shown;
}
