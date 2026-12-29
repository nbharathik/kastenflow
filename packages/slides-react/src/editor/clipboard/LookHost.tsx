import { type JSX, useCallback, useEffect, useSyncExternalStore } from "react";

import { followedMark } from "../brand/following.ts";
import { lazyPart } from "../lazy.tsx";
import type { EditorSession } from "../session/session.ts";
import { useEditorValue } from "../useEditor.ts";
import { type LookOffer, closeLookOffer, lookOffer, watchLookOffer } from "./look-offer.ts";

const Bar = lazyPart<{ session: EditorSession; offer: LookOffer }>(() => import("./LookBar.tsx").then((module) => module.LookBar));
const NewLook = lazyPart<{ session: EditorSession }>(() => import("../brand/NewLookBar.tsx").then((module) => module.NewLookBar));

/** Where the two quiet offers about looks appear: for something just pasted from another deck, and for a deck whose project has a new look. */
export function LookHost({ session }: { session: EditorSession }): JSX.Element | null {
  const offer = useSyncExternalStore(
    useCallback((listener: () => void) => watchLookOffer(session, listener), [session]),
    () => lookOffer(session),
  );
  const revision = useEditorValue(session, (state) => state.revision);
  const slide = useEditorValue(session, (state) => state.slideId);
  const follows = useEditorValue(session, (state) => followedMark(state.deck.theme) !== null);
  const stands = offer !== null && offer.revision === revision;
  // Any other change, or another slide for something pasted on this one, and the question is over.
  useEffect(() => {
    if (offer && !stands) closeLookOffer(session);
  }, [session, offer, stands]);
  useEffect(() => {
    const asked = lookOffer(session);
    if (asked?.kind === "elements" && !session.slide.elements.some((element) => asked.ids.includes(element.id))) closeLookOffer(session);
  }, [session, slide]);
  if (offer && stands) return <Bar.Part session={session} offer={offer} />;
  return follows ? <NewLook.Part session={session} /> : null;
}
