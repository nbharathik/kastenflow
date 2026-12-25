import { type JSX, useMemo } from "react";

import { useUiValue } from "../chrome/useUiValue.ts";
import { DropMenu } from "../menus/DropMenu.tsx";
import { useDropdown } from "../menus/useDropdown.ts";
import { zoomItems, zoomText } from "../menus/items-view.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";
import "./stage-foot.css";

/** Which slide this is and how large it is shown, in quiet words at the lower right of the stage; a press on the size offers the others. */
export function StageFoot({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const number = useEditorValue(session, (state) => state.deck.slides.findIndex((slide) => slide.id === state.slideId) + 1);
  const count = useEditorValue(session, (state) => state.deck.slides.length);
  const zoom = useUiValue(ui, (state) => state.zoom);
  const fit = useUiValue(ui, (state) => state.fitZoom);
  const ctx = useMemo(() => ({ session, ui }), [session, ui]);
  const dd = useDropdown();
  const size = zoomText(zoom === "fit" ? fit : zoom);
  return (
    <div className="ks-stage-foot">
      <div className="ks-stage-foot-words">
        <span>{`${number} of ${count}`}</span>
        <button type="button" className="ks-btn ks-stage-zoom" aria-label={`Zoom, ${zoom === "fit" ? `fits the window, ${size}` : size}`} data-ks-keep-focus="" onMouseDown={(event) => event.preventDefault()} {...dd.trigger}>
          {size}
        </button>
      </div>
      <DropMenu dd={dd} ui={ui} label="Zoom" items={() => zoomItems(ctx)} />
    </div>
  );
}
