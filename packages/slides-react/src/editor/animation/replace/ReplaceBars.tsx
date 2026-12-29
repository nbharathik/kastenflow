import { type JSX, useEffect } from "react";

import { hiddenOn, replacementsOn, rivals } from "../../../animation/undecided.ts";
import type { EditorSession } from "../../session/session.ts";
import { useEditorValue } from "../../useEditor.ts";
import { keepAnimation, keepOriginal } from "./decide.ts";
import { lookAt, setLook } from "./look.ts";
import "./replace.css";

/** The gap under the picture, the least distance from the page's left edge, and the room a picture's own bar takes. That one stands above the picture, and below it where there is no room above. */
const GAP = 8;
const INSET = 6;
const OTHER_BAR = 48;

/**
 * A quiet bar at an animation that was made of things on the slide: look at either, and keep one. Drawn over the slide, never in it. Until
 * the person decides, a talk and an export show the original.
 */
export function ReplaceBars({ session, zoom, hidden = false }: { session: EditorSession; zoom: number; hidden?: boolean }): JSX.Element | null {
  const slide = useEditorValue(session, () => session.slide);
  const selection = useEditorValue(session, (state) => state.selection);
  const waiting = replacementsOn(slide);
  // The things the animation was made of may still be selected when it arrives: handles round what is not shown would be puzzling.
  useEffect(() => {
    const unseen = hiddenOn(slide, (id) => lookAt(session, id));
    if (selection.some((id) => unseen.has(id))) session.select(selection.filter((id) => !unseen.has(id)));
  }, [session, slide, selection]);

  if (waiting.length === 0 || hidden) return null;
  return (
    <div className="ks-replace-layer">
      {waiting.map((one, i) => {
        // One bar for one place: that of the last animation made of the same things.
        if (waiting.slice(i + 1).some((other) => rivals(one, other))) return null;
        const { id } = one.animation;
        const box = session.elements.boxOf(one.animation);
        if (!box) return null;
        const look = lookAt(session, id);
        const top = (box.y + box.h) * zoom + GAP + (box.y * zoom < OTHER_BAR ? OTHER_BAR - GAP : 0);
        return (
          <div
            key={id}
            className="ks-replace-bar"
            role="toolbar"
            aria-label="The new animation"
            data-selbar=""
            style={{ left: Math.max(box.x * zoom, INSET), top }}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.key !== "Escape" && event.stopPropagation()}
          >
            <span className="ks-replace-look" role="group" aria-label="Look at">
              <button type="button" aria-pressed={look === "animation"} onClick={() => setLook(session, id, "animation")}>
                Animation
              </button>
              <button type="button" aria-pressed={look === "original"} onClick={() => setLook(session, id, "original")}>
                Original
              </button>
            </span>
            <button type="button" title="A talk shows the original until you keep the animation" onClick={() => keepOriginal(session, id)}>
              Keep the original
            </button>
            <button type="button" className="is-main" title="The original goes. Undo brings it back" onClick={() => keepAnimation(session, id)}>
              Keep the animation
            </button>
          </div>
        );
      })}
    </div>
  );
}
