import { type JSX, Suspense, lazy, useState, useSyncExternalStore } from "react";

import type { CanvasToolProps } from "../tools/CanvasTools.tsx";
import { useEditorValue } from "../useEditor.ts";
import { sheetOf } from "./state.ts";

/** The sheet itself is loaded when the first is opened. */
const ChartSheet = lazy(() => import("./ChartSheet.tsx").then((module) => ({ default: module.ChartSheet })));

/** The numbers of the chart that was opened, beside it. All it puts over the slide is an unseen box where the chart is, to stand beside. */
export function ChartSheetLayer({ session, ui, zoom }: CanvasToolProps): JSX.Element | null {
  const sheet = sheetOf(session);
  const { id } = useSyncExternalStore(sheet.subscribe, sheet.getSnapshot, sheet.getSnapshot);
  const [mark, setMark] = useState<HTMLElement | null>(null);
  // Followed while a sheet is open only: the chart is another object after each change of it.
  const chart = useEditorValue(session, () => (id === null ? null : sheet.chart));
  if (!chart) return null;
  const box = session.elements.boxOf(chart);
  if (!box) return null;
  return (
    <>
      <span ref={setMark} aria-hidden="true" style={{ position: "absolute", pointerEvents: "none", left: box.x * zoom, top: box.y * zoom, width: box.w * zoom, height: box.h * zoom }} />
      {mark ? (
        <Suspense fallback={null}>
          <ChartSheet key={chart.id} session={session} ui={ui} sheet={sheet} chart={chart} mark={mark} />
        </Suspense>
      ) : null}
    </>
  );
}
