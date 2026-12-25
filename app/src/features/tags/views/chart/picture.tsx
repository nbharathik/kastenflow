// A chart as a picture that stands by itself: its marks, what the colours mean
// and its numbers, in the light colours, since it goes where the app's own are
// not known. Drawn with the marks of the chart on screen.

import { renderToStaticMarkup } from "react-dom/server";

import { canStack, fitsPie, share, slotOf } from "../../../widgets/data/chart";
import { figure } from "../../../widgets/model/figure";
import { cut, widthOf } from "../../../widgets/view/parts/chart-text";
import { Bars, endNames, Lines, LyingBars, lyingRow, PIE, Slices, type MarksProps } from "../../../widgets/view/parts/ChartMarks";
import type { ChartData } from "./data";

const COLOURS = ["#0075de", "#ad5008", "#7f4da5", "#2c7551", "#31302e", "#ad3774"];
const STYLE = `text{fill:#64615c;font:12px Inter,system-ui,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;font-variant-numeric:tabular-nums}
.kasten-w-chart-value,.title{fill:#31302e}.title{font-size:14px;font-weight:600}.kasten-w-chart-whole{fill:#31302e;font-size:20px;font-weight:600}.large{fill:#31302e;font-size:48px;font-weight:600}
.kasten-w-chart-line{stroke:#ebebeb}.kasten-w-chart-ground{stroke:#cfccc6}.kasten-w-chart-stroke{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.kasten-w-chart-area{fill-opacity:.22}.kasten-w-chart-dot,.kasten-w-chart-slice{stroke:#fff;stroke-width:2;stroke-linejoin:round}
${COLOURS.map((c, i) => `.kasten-w-s${i}{fill:${c}}.kasten-w-s${i} :is(.kasten-w-chart-fill,.kasten-w-chart-area,.kasten-w-chart-dot),.kasten-w-chart-slice.kasten-w-s${i}{fill:${c}}.kasten-w-s${i} .kasten-w-chart-stroke{stroke:${c}}`).join("\n")}`;

const EDGE = 16;

/** The SVG of the chart, `title` over it; null when there is nothing to draw. */
export function chartPicture({ settings, drawing, whole, what, problem }: ChartData, title: string, wide = 720): string | null {
  if (problem) return null;
  const { labels, series } = drawing;
  const { kind } = settings;
  const say = (value: number) => figure(value);
  const width = wide - 2 * EDGE;
  const pie = (kind === "pie" || kind === "ring") && fitsPie(drawing);
  const area = kind === "area";
  const line = kind === "line" || area;
  const stacked = (settings.measure === "count" || settings.measure === "sum") && kind !== "line" && canStack(drawing);
  const lying = kind === "bar";
  const height = kind === "number" ? 90 : pie ? Math.max(PIE, labels.length * 24) : lying ? lyingRow(labels.length, stacked ? 1 : series.length) * labels.length : 300;
  // The names of the colours, in as many lines as they need.
  const keys: { name: string; slot: number; x: number; y: number }[] = [];
  if (kind !== "number" && !pie && series.length > 1 && !(line && !area && endNames(drawing, width))) {
    let [x, y] = [0, 0];
    series.forEach((s, i) => {
      const name = cut(s.name, 160);
      const w = widthOf(name) + 30;
      if (x > 0 && x + w > width) [x, y] = [0, y + 18];
      keys.push({ name, slot: slotOf(s, i), x, y });
      x += w;
    });
  }
  const top = EDGE + 24;
  const under = top + (keys.length > 0 ? keys.at(-1)!.y + 26 : 0);
  const marks: MarksProps = { drawing, width, height, active: null, say, stacked, area };
  const all = pie ? series[0]!.values.reduce<number>((sum, v) => sum + (v ?? 0), 0) : 0;
  const tall = under + height + EDGE;
  return renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={wide} height={tall} viewBox={`0 0 ${wide} ${tall}`}>
      <style>{STYLE}</style>
      <rect width={wide} height={tall} fill="#ffffff" />
      <text className="title" x={EDGE} y={EDGE + 12}>
        {cut(title, width * 0.85)}
      </text>
      {keys.map((key) => (
        <g key={`${key.x} ${key.y}`} transform={`translate(${EDGE + key.x} ${top + key.y})`}>
          <rect className={`kasten-w-s${key.slot}`} width={10} height={10} y={3} rx={3} />
          <text x={16} y={12}>
            {key.name}
          </text>
        </g>
      ))}
      <g transform={`translate(${EDGE} ${under})`}>
        {kind === "number" ? (
          <>
            <text className="large" y={48}>
              {whole === null ? "–" : say(whole)}
            </text>
            <text y={74}>{what}</text>
          </>
        ) : pie ? (
          <>
            {kind === "ring" && (
              <text className="kasten-w-chart-whole" x={PIE / 2} y={PIE / 2} dy="0.35em" textAnchor="middle">
                {say(all)}
              </text>
            )}
            <Slices drawing={drawing} active={null} hole={kind === "ring" ? 0.62 : 0} onActive={() => {}} />
            {labels.map((label, i) => (
              <g key={i} transform={`translate(${PIE + 32} ${i * 24 + 6})`}>
                <rect className={`kasten-w-s${i}`} width={10} height={10} y={3} rx={3} />
                <text x={18} y={12}>
                  {cut(label.short, 200)}
                </text>
                <text className="kasten-w-chart-value" x={310} y={12} textAnchor="end">
                  {say(series[0]!.values[i] ?? 0)}
                </text>
                <text x={360} y={12} textAnchor="end">
                  {share(series[0]!.values[i] ?? 0, all)}
                </text>
              </g>
            ))}
          </>
        ) : line ? (
          <Lines {...marks} />
        ) : lying ? (
          <LyingBars {...marks} />
        ) : (
          <Bars {...marks} />
        )}
      </g>
    </svg>,
  );
}
