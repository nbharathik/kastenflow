import { type JSX, useState, useSyncExternalStore } from "react";

import { SheetGrid } from "../chart-sheet/SheetGrid.tsx";
import { SourcePane, canTakeTables } from "../chart-sheet/SourcePane.tsx";
import { type ChartElement, sheetOf } from "../chart-sheet/state.ts";
import { compositeSpec, newComposite } from "../composite-kinds.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { chartSaysTitle, insertPlaced, placeHow } from "../insert-composite.ts";
import { ChartLook } from "../panels/format/composites/ChartSection.tsx";
import { SHAPES, type ChartShape, isRound, shapeOf } from "../panels/format/composites/chart-shape.ts";
import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";
import { useEditor } from "../useEditor.ts";
import { ChartPicture } from "./chart-pictures.tsx";
import { isSample, pickShape } from "./chart-samples.ts";
import { type Draft, madeIn, openDraft, takenFrom, useDraft } from "./draft.ts";
import { MakeWindow, Part } from "./MakeWindow.tsx";
import { Preview } from "./Preview.tsx";
import { standing } from "./standing.ts";
import { Tiles } from "./Tiles.tsx";

const SHAPE_NAMES = Object.keys(SHAPES) as ChartShape[];
const { size } = compositeSpec("chart");

interface Props {
  session: EditorSession;
  chart?: "bar" | "line" | "pie" | undefined;
  onClose(): void;
}

/** A chart: which kind, its numbers in a small spreadsheet, and its titles and looks. */
export function MakeChart({ session, chart = "bar", onClose }: Props): JSX.Element | null {
  const draft = useDraft(session, () => {
    const made = openDraft(session, newComposite("chart", { chart, ownTitle: chartSaysTitle(session) }), size);
    const sheet = sheetOf(made.session);
    sheet.open(made.id);
    // The window opens on the kinds of chart, not in the first cell.
    sheet.takeOpening();
    return made;
  });
  return draft && <Making session={session} draft={draft} onClose={onClose} />;
}

function Making({ session, draft, onClose }: { session: EditorSession; draft: Draft; onClose(): void }): JSX.Element | null {
  const inner = draft.session;
  const { deck } = useEditor(inner);
  const sheet = sheetOf(inner);
  const state = useSyncExternalStore(sheet.subscribe, sheet.getSnapshot, sheet.getSnapshot);
  const [choosing, setChoosing] = useState(false);
  const imageUrl = useImageUrl(session);
  const made = madeIn(draft);
  if (made?.type !== "chart") return null;
  const chart = made satisfies ChartElement;
  const shape = shapeOf(chart);
  const shown = standing(session, chart, size, placeHow("chart"));
  // Bars and a line need a column for each.
  const one = chart.series.length < 2 && !isSample(chart);

  const insert = (): void => {
    sheet.leave();
    const element = takenFrom(draft);
    if (element) insertPlaced(session, element, size, placeHow("chart"));
    onClose();
  };

  return (
    <MakeWindow
      title="Insert a chart"
      choices={<Tiles label="Kind of chart" value={shape} first tiles={SHAPE_NAMES.map((id) => ({ id, label: SHAPES[id].label, picture: <ChartPicture shape={id} />, disabled: id === "combo" && one }))} onPick={(picked) => pickShape(inner, chart, picked)} />}
      preview={<Preview deck={deck} slide={{ ...inner.slide, elements: [shown.element] }} box={shown.box} label="The chart as it will look on the slide" imageUrl={imageUrl} />}
      away={state.away}
      onInsert={insert}
      onClose={onClose}
    >
      {choosing ? (
        <Part title="Numbers from a table">
          <SourcePane session={inner} sheet={sheet} chart={chart} onDone={() => setChoosing(false)} />
        </Part>
      ) : (
        <Part title="Numbers" action={canTakeTables(session.host) ? <TextButton onClick={() => setChoosing(true)}>From a table…</TextButton> : null}>
          <SheetGrid sheet={sheet} state={state} chart={chart} theme={deck.theme} />
          <p className="ks-mk-says" role="status">
            {sheet.says(chart) || hintOf(shape)}
          </p>
        </Part>
      )}
      <Part title="Look">
        <ChartLook session={inner} charts={[chart]} />
      </Part>
    </MakeWindow>
  );
}

/** What is special about the numbers of this kind, and for the others how they come in fastest. */
function hintOf(shape: ChartShape): string {
  if (isRound(shape)) return "The first column is drawn, a slice for each row.";
  if (shape === "scatter") return "The first column is how far along each point is, the others how high.";
  return "Type over the numbers, or paste cells from a spreadsheet.";
}
