import { type JSX, useCallback, useSyncExternalStore } from "react";

import type { EditorSession } from "../session/session.ts";
import { useEditor } from "../useEditor.ts";
import { addRest, dropOffer, heldOffer, offerShown, watchOffer } from "./rest.ts";
import "./from-page.css";

/** Over the foot of the slide: what of a page did not fit there, and the one button that puts it on a next slide. */
export function RestOffer({ session }: { session: EditorSession }): JSX.Element | null {
  const watch = useCallback((listener: () => void) => watchOffer(session, listener), [session]);
  const held = useCallback(() => heldOffer(session), [session]);
  useSyncExternalStore(watch, held, held);
  // What was put there may be undone, and the slide may be another.
  useEditor(session);
  const offer = offerShown(session);
  if (!offer) return null;
  return (
    <div className="ks-rest" role="status" onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.key === "Escape" && (event.stopPropagation(), dropOffer(session))}>
      <span>{offer.ids.length > 0 ? "The rest fits on another slide" : "This fits on another slide"}</span>
      <button type="button" className="ks-btn ks-text-btn" onClick={() => addRest(session)}>
        Add next slide
      </button>
      <button type="button" className="ks-btn ks-rest-close" aria-label="Leave it out" title="Leave it out" onClick={() => dropOffer(session)}>
        ×
      </button>
    </div>
  );
}
