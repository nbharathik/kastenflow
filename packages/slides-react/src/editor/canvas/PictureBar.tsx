import type { Rect } from "@kasten-slides/canvas";
import { type JSX, useSyncExternalStore } from "react";

import { cropMode } from "../aids/crop-mode.ts";
import { pickedAnimation } from "../animation/model.ts";
import { croppable } from "../commands/crop.ts";
import type { EditorSession } from "../session/session.ts";
import { CommandButton } from "../toolbar/ToolButton.tsx";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";

/** The room the bar takes above the picture, in pixels: its height and a gap. */
const ABOVE = 44;
/** Half the bar's width at most, for keeping it on the page. */
const REACH = 90;

/**
 * A small bar over the one selected picture, so cropping is where the eye is right after a paste. While cropping it holds Done.
 * Drawn over the page like the bar of several things, never in the slide.
 */
export function PictureBar({ session, ui, bounds, zoom, width }: { session: EditorSession; ui: EditorUi; bounds: Rect; zoom: number; width: number }): JSX.Element | null {
  const picture = useEditorValue(session, croppable);
  const animated = useEditorValue(session, (state) => pickedAnimation(state) !== undefined) && session.host.animations !== undefined;
  const cropping = useSyncExternalStore(cropMode.subscribe, cropMode.get, cropMode.get);
  if (picture === null) return null;
  const left = Math.min(Math.max((bounds.x + bounds.w / 2) * zoom, REACH), Math.max(width - REACH, REACH));
  const above = bounds.y * zoom - ABOVE;
  const top = above >= 4 ? above : (bounds.y + bounds.h) * zoom + 8;
  return (
    <div className="ks-selbar" role="toolbar" aria-label="Picture" style={{ left, top }} data-selbar="" onPointerDown={(event) => event.stopPropagation()}>
      {cropping === picture ? (
        <button type="button" className="ks-btn ks-text-btn" onClick={() => cropMode.set(null)}>
          Done
        </button>
      ) : (
        <>
          {animated ? <CommandButton id="animation.play" ctx={{ session, ui }} text="Play" /> : null}
          <CommandButton id="edit.crop" ctx={{ session, ui }} text="Crop" />
        </>
      )}
    </div>
  );
}
