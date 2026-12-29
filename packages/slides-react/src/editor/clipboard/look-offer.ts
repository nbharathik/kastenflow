// The question a paste from another deck asks after the fact. What is pasted takes this deck's look at once; as long as nothing else is
// done, a small bar beside it offers the look it had. Taking it is the same paste made otherwise: still one step of undo.

import type { EditorSession } from "../session/session.ts";
import type { ElementsClip, SlidesClip } from "./format.ts";
import { looksOtherwise } from "./own-look.ts";

export interface LookOffer {
  /** What was pasted, by id: slides, or elements of the slide shown. */
  kind: "slides" | "elements";
  ids: readonly string[];
  /** Whether it has its own look now; the bar then offers this deck's. */
  own: boolean;
  /** The deck as the paste left it: any other change, or an undo, takes the offer away. */
  revision: number;
  /** Pastes it again with the other look. */
  swap(): void;
}

interface Kept {
  offer: LookOffer | null;
  listeners: Set<() => void>;
}

const offers = new WeakMap<EditorSession, Kept>();

function keptFor(session: EditorSession): Kept {
  let kept = offers.get(session);
  if (!kept) offers.set(session, (kept = { offer: null, listeners: new Set() }));
  return kept;
}

function set(session: EditorSession, offer: LookOffer | null): void {
  const kept = keptFor(session);
  kept.offer = offer;
  for (const listener of [...kept.listeners]) listener();
}

export const lookOffer = (session: EditorSession): LookOffer | null => keptFor(session).offer;

export function watchLookOffer(session: EditorSession, listener: () => void): () => void {
  const { listeners } = keptFor(session);
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Lets the bar go; what was pasted stays as it is. */
export const closeLookOffer = (session: EditorSession): void => set(session, null);

/** Offers the other look for a paste that was just made (`ids` is what it made), when the copy has a look of its own. */
export function offerOwnLook(session: EditorSession, clip: ElementsClip | SlidesClip, ids: readonly string[], own = false): void {
  if (ids.length === 0 || !looksOtherwise(clip.look, session.deck)) return set(session, null);
  const { slideId, revision } = session.state;
  const at = clip.kind === "slides" ? session.deck.slides.findIndex((slide) => slide.id === ids[0]) : -1;
  // Where the paste put them, which the second paste keeps: a paste steps further each time it is made.
  const places = clip.kind === "elements" ? ids.map((id) => session.slide.elements.find((element) => element.id === id)) : [];
  const swap = (): void => {
    if (session.state.revision !== revision) return set(session, null);
    session.takeBack();
    if (clip.kind === "slides") return offerOwnLook(session, clip, session.slideClipboard.paste(clip, { gap: at, ownLook: !own }), !own);
    session.goTo(slideId);
    const moved = clip.elements.map((element, i) => {
      const place = places[i];
      return element.type !== "group" && place && place.x != null && place.y != null ? { ...element, x: place.x, y: place.y } : element;
    });
    offerOwnLook(session, clip, session.clipboard.pasteElements({ ...clip, elements: moved }, { inPlace: true, ownLook: !own }), !own);
  };
  set(session, { kind: clip.kind, ids, own, revision, swap });
}
