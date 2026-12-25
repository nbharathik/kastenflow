import { followsTable } from "../../../chart-sheet/source.ts";
import { chosenChart, sheetOf } from "../../../chart-sheet/state.ts";
import type { Patch } from "../../../session/elements.ts";
import { TextButton } from "../../../ui/Button.tsx";
import { Row, SelectField, TextField, TriToggle } from "../controls.tsx";
import type { SectionProps } from "../types.ts";
import { agree, json, only, same, shared } from "../values.ts";
import { patchEach } from "../write.ts";
import { ChartGrid } from "./ChartGrid.tsx";
import { type ChartTable, fit, placesPatch, tablePatch, withPlaces } from "./chart-data.ts";
import { type ChartShape, FORMATS, SHAPES, axisTitle, axisTitlePatch, isRound, numberFormat, numberFormatPatch, shapeOf, shapePatch } from "./chart-shape.ts";
import { CompositeSection } from "./CompositeSection.tsx";
import { MixedList } from "./ListEditor.tsx";

const ALL = Object.entries(SHAPES).map(([value, { label }]) => ({ value: value as ChartShape, label }));
const SERIES_MARKS = [
  { value: "bar", label: "Bars" },
  { value: "line", label: "Line" },
] as const;

/** A chart: what it is drawn as, its titles, how its numbers are written, and the table it is drawn from. */
export function ChartSection({ session, ui, elements }: SectionProps) {
  const charts = only(elements, "chart");
  const tables: ChartTable[] = charts.map((c) => ({ categories: c.categories ?? [], series: c.series }));
  const alike = tables.every((t) => same(t, tables[0]));
  const shapes = charts.map(shapeOf);
  const shape = agree<ChartShape>(shapes, "column");
  // Bars and a line need a series for each.
  const choices = charts.every((c) => c.series.length > 1) ? ALL : ALL.filter((choice) => choice.value !== "combo");
  const title = shared(charts.map((c) => c.title ?? ""), "");
  const labels = agree<boolean>(charts.map((c) => c.labels === true), false);
  // A legend is drawn for a pie and for more than one series unless the chart says otherwise.
  const legend = agree<boolean>(charts.map((c) => c.legend ?? (isRound(shapeOf(c)) || c.series.length > 1)), false);
  const axes = shapes.every((s) => !isRound(s)) ? (["x", "y"] as const) : [];
  const format = agree<string>(charts.map(numberFormat), "");
  const formats = typeof format === "string" && format !== "mixed" && !FORMATS.some((f) => f.value === format) ? [...FORMATS, { value: format, label: format }] : FORMATS;
  const change = (patch: Patch) => patchEach(session, charts, () => patch);
  const write = (table: ChartTable) => patchEach(session, charts, (chart) => tablePatch(chart, table));

  const table = tables[0] ?? { categories: [], series: [] };
  const chosen = chosenChart(session);
  const shown = shape === "scatter" ? withPlaces(table) : table;

  return (
    <CompositeSection id="chart" title="Chart" ui={ui} ids={charts.map((c) => c.id)}>
      <Row label="Type">
        <SelectField label="Chart type" value={shape} options={choices} onPick={(picked) => patchEach(session, charts, (chart) => ({ ...shapePatch(chart, picked), ...(picked === "scatter" ? placesPatch(chart) : {}) }))} />
      </Row>
      <Row label="Title" wide>
        <div data-primary="">
          <TextField label="Chart title" value={title.value} mixed={title.mixed} placeholder="No title" onCommit={(text) => change({ title: text.trim() === "" ? null : text })} />
        </div>
      </Row>
      {axes.map((axis) => {
        const words = shared(charts.map((c) => axisTitle(c, axis)), "");
        const name = axis === "x" ? "Bottom axis" : "Side axis";
        return (
          <Row key={axis} label={name} wide>
            <TextField label={`${name} title`} value={words.value} mixed={words.mixed} placeholder="No title" onCommit={(text) => patchEach(session, charts, (chart) => axisTitlePatch(chart, axis, text))} />
          </Row>
        );
      })}
      <Row label="Numbers">
        <SelectField label="How numbers are written" value={format} options={formats} onPick={(picked) => patchEach(session, charts, (chart) => numberFormatPatch(chart, picked))} />
      </Row>
      <TriToggle label="Legend" on={legend} onChange={(on) => change({ legend: on })} />
      <TriToggle label="Numbers on the chart" on={labels} onChange={(on) => change({ labels: on })} />
      {alike ? (
        <>
          {shape === "combo"
            ? tables[0]?.series.map((series, i) => (
                <Row key={i} label={series.name || `Series ${i + 1}`}>
                  <SelectField label={`Series ${i + 1} is drawn as`} value={series.mark === "line" ? "line" : "bar"} options={SERIES_MARKS} onPick={(mark) => change({ series: json(charts[0]?.series.map((s, j) => (i === j ? { ...s, mark } : s)) ?? []) })} />
                </Row>
              ))
            : null}
          {chosen ? (
            <div className="ks-sp-inline">
              <TextButton onClick={() => sheetOf(session).open(chosen.id)}>Edit beside the chart</TextButton>
              {followsTable(chosen) ? <TextButton onClick={() => ui.openDialog("chart-changes")}>Update numbers…</TextButton> : null}
            </div>
          ) : null}
          <ChartGrid table={fit(shown)} points={shape === "scatter"} onChange={write} />
          {shape !== "mixed" && isRound(shape) ? <p className="ks-sp-hint">A {shape} shows the first column only.</p> : null}
          {shape === "scatter" ? <p className="ks-sp-hint">The first column is how far along each point is, the others how high.</p> : null}
        </>
      ) : (
        <MixedList what="data" />
      )}
    </CompositeSection>
  );
}
