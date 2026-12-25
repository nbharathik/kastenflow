// A chart of a database on paper: the drawing the app shows, as a picture with every colour written out, and its numbers in a table.

import type { Block } from "@kastenflow/web-viewer/render";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { chartOf, numbersOf, type ChartData } from "../../tags/views/chart/data";
import { canStack, fitsPie, share, slotOf } from "../../widgets/data/chart";
import { cut, widthOf } from "../../widgets/view/parts/chart-text";
import { Bars, Lines, LyingBars, lyingRow, PIE, Slices, type MarksProps } from "../../widgets/view/parts/ChartMarks";
import { figure } from "../../widgets/model/figure";
import { titleOf } from "../../workspace/names";
import { relatedNote } from "../../panel/links/related";
import { usePrefs } from "../../workspace/prefs";
import { fileStem } from "../names";
import type { Asset } from "../types";
import { PALETTES, SANS, type Palette } from "./board-paint";
import type { DatabaseRows } from "./database-rows";
import { bold, bytesOf, line, said, words } from "./parts";

const WIDTH = 640;
const HEIGHT = 300;
const ROW = 20;
const say = (value: number): string => figure(value);

export function chartData(rows: DatabaseRows): ChartData {
  return chartOf(rows.shown, rows.view, rows.schema, {
    weekStart: usePrefs.getState().weekStart,
    titleOf: (id) => {
      const found = relatedNote(rows.notes, id);
      return found ? titleOf(found) : id;
    },
  });
}

/** The chart's colours, in the order of `data.css`. */
const marksOf = (palette: Palette, theme: "light" | "dark"): string[] => [palette.accent, palette.presets["2"]!, palette.presets["6"]!, palette.presets["4"]!, palette.ink, theme === "dark" ? "#f06fb2" : "#d6409f"];

/** What the styles of the app say of each part, as attributes: a picture in a file has no style sheet. */
function painted(svg: string, palette: Palette, colours: readonly string[]): string {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  for (const element of Array.from(doc.querySelectorAll("*"))) {
    const is = (name: string) => element.classList.contains(`kasten-w-chart-${name}`);
    const slot = /\bkasten-w-s(\d)\b/.exec(element.closest('[class*="kasten-w-s"]')?.getAttribute("class") ?? "")?.[1];
    const mark = colours[Number(slot ?? 0)] ?? palette.accent;
    const set = (attributes: Record<string, string>) => Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    if (element.localName === "text") set({ fill: is("value") || is("whole") ? palette.ink : palette.muted, "font-size": is("whole") ? "20" : "12", ...(is("whole") ? { "font-weight": "bold" } : {}) });
    else if (is("line")) set({ stroke: palette.line });
    else if (is("ground")) set({ stroke: palette.muted });
    else if (is("fill") || is("key")) set({ fill: mark });
    else if (is("area")) set({ fill: mark, "fill-opacity": "0.22" });
    else if (is("stroke")) set({ fill: "none", stroke: mark, "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" });
    else if (is("dot") || is("slice")) set({ fill: mark, stroke: palette.board, "stroke-width": "2" });
    // Not every program that opens a picture knows `dy` in parts of the text's size.
    if (element.getAttribute("dy") === "0.35em") element.setAttribute("dy", is("whole") ? "7" : "4.2");
  }
  for (const element of Array.from(doc.querySelectorAll("[class]"))) element.removeAttribute("class");
  return new XMLSerializer().serializeToString(doc);
}

interface Key {
  name: string;
  slot: number;
}

/** The names of the series over the drawing, as many to a line as fit; and how high they are together. */
function legend(keys: readonly Key[]): { drawn: ReactNode; height: number } {
  let [x, y] = [0, 0];
  const drawn = keys.map(({ name, slot }, i) => {
    const text = cut(name, 200);
    const wide = widthOf(text) + 32;
    if (x > 0 && x + wide > WIDTH) [x, y] = [0, y + ROW];
    const at = x;
    x += wide;
    return (
      <g key={i} className={`kasten-w-s${slot}`}>
        <rect className="kasten-w-chart-key" x={at} y={y + 4} width={10} height={10} rx={2} />
        <text x={at + 16} y={y + 13}>
          {text}
        </text>
      </g>
    );
  });
  return { drawn, height: keys.length > 0 ? y + ROW + 6 : 0 };
}

function pie({ settings, drawing }: ChartData): { drawn: ReactNode; height: number } {
  const values = drawing.series[0]!.values.map((v) => v ?? 0);
  const whole = values.reduce((sum, v) => sum + v, 0);
  const ring = settings.kind === "ring";
  const height = Math.max(PIE, values.length * 24);
  const top = (height - values.length * 24) / 2;
  const drawn = (
    <>
      <g transform={`translate(0 ${(height - PIE) / 2})`}>
        <Slices drawing={drawing} active={null} hole={ring ? 0.62 : 0} onActive={() => undefined} />
        {ring && (
          <text className="kasten-w-chart-whole" x={PIE / 2} y={PIE / 2} dy="0.35em" textAnchor="middle">
            {say(whole)}
          </text>
        )}
      </g>
      {values.map((value, i) => (
        <g key={i} className={`kasten-w-s${i}`} transform={`translate(${PIE + 32} ${top + i * 24})`}>
          <rect className="kasten-w-chart-key" x={0} y={7} width={10} height={10} rx={2} />
          <text x={18} y={16}>
            {cut(drawing.labels[i]!.short, 240)}
          </text>
          <text className="kasten-w-chart-value" x={340} y={16} textAnchor="end">
            {say(value)}
          </text>
          <text x={400} y={16} textAnchor="end">
            {share(value, whole)}
          </text>
        </g>
      ))}
    </>
  );
  return { drawn, height };
}

/** The chart as the app draws it at the width of a page; null where there is nothing to draw, or one number says it all. */
export function chartPicture(rows: DatabaseRows, chart: ChartData, theme: "light" | "dark"): Asset | null {
  const { settings, drawing, problem } = chart;
  if (problem || settings.kind === "number") return null;
  const round = settings.kind === "pie" || settings.kind === "ring";
  let made: { drawn: ReactNode; height: number };
  if (round && fitsPie(drawing)) made = pie(chart);
  else {
    const area = settings.kind === "area";
    const line = settings.kind === "line" || area;
    const stacked = settings.kind !== "line" && (settings.measure === "count" || settings.measure === "sum") && canStack(drawing);
    const lying = settings.kind === "bar";
    const height = lying ? lyingRow(drawing.labels.length, stacked ? 1 : drawing.series.length) * drawing.labels.length : HEIGHT;
    const marks: MarksProps = { drawing, width: WIDTH, height, active: null, say, stacked, area };
    const names = legend(drawing.series.length > 1 ? drawing.series.map((s, i) => ({ name: s.name, slot: slotOf(s, i) })) : []);
    made = {
      drawn: (
        <>
          {names.drawn}
          <g transform={`translate(0 ${names.height})`}>{line ? <Lines {...marks} /> : lying ? <LyingBars {...marks} /> : <Bars {...marks} />}</g>
        </>
      ),
      height: names.height + height,
    };
  }
  const palette = PALETTES[theme];
  const svg = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={WIDTH} height={made.height} viewBox={`0 0 ${WIDTH} ${made.height}`} fontFamily={SANS}>
      {made.drawn}
    </svg>,
  );
  return { bytes: bytesOf(painted(svg, palette, marksOf(palette, theme))), type: "image/svg+xml", name: `${fileStem(rows.view.name)}.svg`, width: WIDTH, height: made.height };
}

/** The chart's numbers: its one number, or a table with a row for each group. */
export function chartNumbers(chart: ChartData): Block[] {
  const { settings, drawing, problem, whole, what } = chart;
  if (problem) return [said(`${problem}.`)];
  if (settings.kind === "number") return [line([bold(whole === null ? "–" : say(whole)), ...words(` ${what}`)])];
  const { columns } = numbersOf(chart);
  const rows = drawing.labels.map((label, i) => [words(label.full), ...drawing.series.map((s) => words(typeof s.values[i] === "number" ? say(s.values[i]) : "–"))]);
  const table: Block = { type: "table", align: columns.map((_, i) => (i === 0 ? null : "right")), head: columns.map((name) => words(name)), rows };
  return [table, ...(drawing.note ? [said(`${drawing.note}.`)] : [])];
}

export const chartBlocks = (rows: DatabaseRows): Block[] => chartNumbers(chartData(rows));
