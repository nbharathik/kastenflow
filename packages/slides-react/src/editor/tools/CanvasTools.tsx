// What the slide tools draw over the slide: the plus at the end of a part, the numbers beside a chart. They stand beside the
// handles, in screen pixels, and never in the slide itself, so no thumbnail and no export has them.

import type { JSX } from "react";

import { ChartSheetLayer } from "../chart-sheet/ChartSheetLayer.tsx";
import { GrowLayer } from "../grow/GrowLayer.tsx";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";

export interface CanvasToolProps {
  session: EditorSession;
  ui: EditorUi;
  /** Pixels on screen per slide unit. */
  zoom: number;
}

export function CanvasTools(props: CanvasToolProps): JSX.Element {
  return (
    <>
      <GrowLayer {...props} />
      <ChartSheetLayer {...props} />
    </>
  );
}
