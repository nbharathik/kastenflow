import { type JSX, type KeyboardEvent, type SyntheticEvent, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { editorOf, focusIsLost, focusedNow, giveFocusBack } from "../focus/home.ts";
import { runCommand } from "../commands/index.ts";
import type { EditorSession } from "../session/session.ts";
import { IconButton, TextButton } from "../ui/Button.tsx";
import { holdCover } from "../ui/covers.ts";
import { popoverLayer, wearLookOf } from "../ui/popover-layer.ts";
import type { EditorUi } from "../ui-state.ts";
import { useUiState } from "../useUi.ts";
import { textAt } from "./cells.ts";
import { besideChart } from "./place.ts";
import { SheetGrid } from "./SheetGrid.tsx";
import { SourcePane, canTakeTables } from "./SourcePane.tsx";
import { followsTable, placeName } from "./source.ts";
import { type ChartElement, type ChartSheet as Sheet, tableOf } from "./state.ts";
import "./chart-sheet.css";

interface Props {
  session: EditorSession;
  ui: EditorUi;
  sheet: Sheet;
  chart: ChartElement;
  /** The box over the slide where the chart is. */
  mark: HTMLElement;
}

/** What is pressed, typed, copied or turned in the sheet is not meant for the slide it is drawn from (React hands events on by who drew what). */
const stay = (event: SyntheticEvent): void => event.stopPropagation();
const OWN_EVENTS = {
  onKeyUp: stay, onPointerDown: stay, onPointerMove: stay, onPointerUp: stay, onPointerCancel: stay, onPointerOver: stay, onPointerOut: stay, onMouseDown: stay, onMouseMove: stay, onMouseUp: stay, onClick: stay, onDoubleClick: stay,
  onContextMenu: stay, onWheel: stay, onCopy: stay, onCut: stay, onPaste: stay, onDragOver: stay, onDrop: stay, onFocus: stay, onBlur: stay,
};

/** Where the sheet stands: beside the chart, and again whenever the chart, the sheet or the window changes size or the slide is scrolled. */
function usePlace(box: { current: HTMLElement | null }, mark: HTMLElement) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const place = (): void => {
      const next = besideChart(mark.getBoundingClientRect(), { w: element.offsetWidth, h: element.offsetHeight }, { w: window.innerWidth, h: window.innerHeight });
      setAt((now) => (now && now.left === next.left && now.top === next.top ? now : next));
    };
    place();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    watcher?.observe(element);
    watcher?.observe(mark);
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [box, mark]);
  return at;
}

/** The numbers of a chart as a small spreadsheet beside it. The chart follows each key; Escape closes the cell, then the sheet. */
export function ChartSheet({ session, ui, sheet, chart, mark }: Props): JSX.Element {
  const state = useSyncExternalStore(sheet.subscribe, sheet.getSnapshot, sheet.getSnapshot);
  // A dialog is drawn under the layer the sheet is in, so the sheet steps aside for it, as it does for the host's own windows.
  const aside = useUiState(ui).dialog !== null || state.away;
  const scope = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const at = usePlace(box, mark);
  const [choosing, setChoosing] = useState(false);

  useLayoutEffect(() => {
    const layer = scope.current;
    if (!layer) return;
    wearLookOf(layer, mark.parentElement);
    // A tab that is hidden keeps what is drawn on the page's body: it is put out of sight with the tab, and back with it.
    layer.hidden = false;
    return () => {
      layer.hidden = true;
    };
  }, [mark]);

  // The focus goes back to the slide with the sheet. A native web view would cover the sheet, and steps aside meanwhile.
  useEffect(() => {
    const editor = editorOf(mark);
    const before = focusedNow();
    const from = box.current?.contains(before) ? null : before;
    const release = holdCover();
    return () => {
      release();
      // Something on the slide is dragged, or the sheet is closed: what was being typed is in the chart already, and ends here.
      sheet.leave();
      queueMicrotask(() => giveFocusBack(from, editor));
    };
  }, [mark, sheet]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    event.stopPropagation();
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    if (choosing) setChoosing(false);
    else sheet.close();
  };

  const table = tableOf(chart);
  const picked = sheet.shown(table, state.at);
  const says = picked.odd && !state.typing ? `“${picked.text}” is not a number. The chart has ${textAt(table, state.at) || "nothing"} here.` : state.note;
  const context = { session, ui };

  return createPortal(
    <div ref={scope} className="ks-popover-scope ks-chs-scope">
      <div
        ref={box}
        className="ks-popover ks-chs"
        role="dialog"
        aria-label="Numbers of the chart"
        data-ks-keep-focus=""
        style={{ left: at?.left ?? 0, top: at?.top ?? 0, ...(at ? {} : { opacity: 0 }), ...(aside ? { display: "none" } : {}) }}
        {...OWN_EVENTS}
        onKeyDown={onKeyDown}
      >
        <div className="ks-chs-head">
          <span className="ks-chs-title">{choosing ? "From a table" : "Numbers"}</span>
          <IconButton icon="x" label="Close" onClick={() => sheet.close()} />
        </div>
        {choosing ? (
          <SourcePane
            session={session}
            sheet={sheet}
            chart={chart}
            onDone={() => {
              setChoosing(false);
              // The button that had the focus is gone with the pane.
              requestAnimationFrame(() => focusIsLost() && box.current?.querySelector<HTMLElement>(".ks-chs-input")?.focus());
            }}
          />
        ) : (
          <>
            <SheetGrid sheet={sheet} state={state} chart={chart} theme={session.deck.theme} />
            <p className="ks-chs-says" role="status">
              {says}
            </p>
            {followsTable(chart) || canTakeTables(session.host) ? (
              <div className="ks-chs-foot">
                <span className="ks-chs-from" title={followsTable(chart) ? placeName(chart.source) : undefined}>
                  {followsTable(chart) ? `From ${placeName(chart.source)}` : ""}
                </span>
                {followsTable(chart) ? <TextButton onClick={() => void runCommand("chart.update", context)}>Update numbers…</TextButton> : null}
                {canTakeTables(session.host) ? (
                  <TextButton className="ks-chs-quiet" onClick={() => setChoosing(true)}>
                    From a table…
                  </TextButton>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>,
    popoverLayer(),
  );
}
