// The drawings of a chart, each a small SVG in the window's own colours and
// text sizes. Its size is given in pixels, so its words never stretch.

import { scaleOf, type Drawing, type Scale } from "../../data/chart";
import { cut, widthOf } from "./chart-text";

export const HEIGHT = 200;
const TOP = 18;
const FOOT = 22;
const THICK = 24;

export interface MarksProps {
  drawing: Drawing;
  width: number;
  /** The place under the pointer or the keys. */
  active: number | null;
  say(value: number): string;
}

interface FrameProps extends MarksProps {
  scale: Scale;
  left: number;
  right: number;
  /** Each value stands on its mark, so the lines behind it would only repeat it. */
  bare?: boolean;
}

/** How high `value` stands. */
const heightOf = (scale: Scale) => (value: number) => TOP + (HEIGHT - TOP - FOOT) * (1 - (value - scale.min) / (scale.max - scale.min));

/** A step of the axis: its number without the unit, which stands with the values. */
const step = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 6, notation: Math.abs(value) >= 10_000 ? "compact" : "standard" });

const axisRoom = (scale: Scale) => Math.ceil(Math.max(...scale.ticks.map((t) => widthOf(step(t))))) + 8;

/** The lines behind the marks, the numbers beside them and the names under them. */
function Frame({ drawing, width, active, scale, left, right, bare = false }: FrameProps) {
  const y = heightOf(scale);
  const band = (width - left - right) / drawing.labels.length;
  const widest = Math.max(...drawing.labels.map((l) => widthOf(l.short)));
  // Names that do not fit are cut while something of them is left to read; else every second or third is written.
  const every = widest + 8 <= band || (!drawing.time && band >= 44) ? 1 : Math.ceil((Math.min(widest, 90) + 12) / band);
  return (
    <>
      {active !== null && <rect className="kasten-w-chart-band" x={left + active * band} y={TOP - 6} width={band} height={HEIGHT - TOP - FOOT + 6} rx={4} />}
      {!bare &&
        scale.ticks.map((tick) => (
          <g key={tick}>
            {tick !== 0 && <line className="kasten-w-chart-line" x1={left} x2={width - right} y1={Math.round(y(tick)) + 0.5} y2={Math.round(y(tick)) + 0.5} />}
            <text className="kasten-w-chart-tick" x={left - 8} y={y(tick)} dy="0.35em" textAnchor="end">
              {step(tick)}
            </text>
          </g>
        ))}
      {drawing.labels.map((label, i) => {
        if (i % every !== 0) return null;
        const words = cut(label.short, every === 1 ? Math.max(band - 6, 20) : 90);
        // The first and the last name stay inside the drawing.
        const half = widthOf(words) / 2;
        const x = Math.min(width - half, Math.max(half, left + (i + 0.5) * band));
        return (
          <text key={i} className="kasten-w-chart-name" x={x} y={HEIGHT - 6} textAnchor="middle">
            {words !== label.full && <title>{label.full}</title>}
            {words}
          </text>
        );
      })}
    </>
  );
}

/** The zero line, over the marks that begin on it. */
const Ground = ({ scale, left, to }: { scale: Scale; left: number; to: number }) => {
  const y = Math.round(heightOf(scale)(Math.max(scale.min, Math.min(scale.max, 0)))) + 0.5;
  return <line className="kasten-w-chart-ground" x1={left} x2={to} y1={y} y2={y} />;
};

const valuesOf = ({ series }: Drawing) => series.flatMap((s) => s.values).filter((v): v is number => v !== null);

/** Where the marks begin and end between the numbers beside them. */
interface Layout {
  scale: Scale;
  left: number;
  right: number;
}

export function barLayout(drawing: Drawing, width: number, say: MarksProps["say"]): Layout & { bare: boolean } {
  const { labels, series } = drawing;
  const values = valuesOf(drawing);
  const scale = scaleOf(values, true);
  // One series whose numbers fit over their bars needs no axis beside it.
  const bare = series.length === 1 && labels.length <= 14 && values.every((v) => widthOf(say(v)) + 4 <= width / labels.length);
  return { scale, bare, left: bare ? 0 : axisRoom(scale), right: 0 };
}

/** `ends` is what stands at the end of each line: its name, or the last value of a single one. */
export function lineLayout(drawing: Drawing, width: number, say: MarksProps["say"]): Layout & { ends: string[] } {
  const { series } = drawing;
  const scale = scaleOf(valuesOf(drawing), false);
  const named = endNames(drawing, width);
  const ends = series.map((s) => (named ? cut(s.name, 120) : series.length === 1 && lastOf(s.values) >= 0 ? say(s.values[lastOf(s.values)]!) : ""));
  return { scale, ends, left: axisRoom(scale), right: Math.ceil(Math.max(6, ...ends.map((e) => (e ? widthOf(e) + 10 : 0)))) };
}

/** A bar from the zero line, its far end rounded. */
function barPath(x: number, w: number, from: number, to: number): string {
  const r = Math.min(4, w / 2, Math.abs(to - from));
  const s = to < from ? 1 : -1;
  return `M${x} ${from}V${to + s * r}Q${x} ${to} ${x + r} ${to}H${x + w - r}Q${x + w} ${to} ${x + w} ${to + s * r}V${from}Z`;
}

export function Bars(props: MarksProps) {
  const { drawing, width, say } = props;
  const { labels, series } = drawing;
  const { scale, left, bare } = barLayout(drawing, width, say);
  const band = (width - left) / labels.length;
  const gap = series.length > 1 && band / series.length > 5 ? 2 : 0;
  const group = Math.min(band * 0.72, series.length * THICK + (series.length - 1) * gap);
  const w = Math.max(1, (group - (series.length - 1) * gap) / series.length);
  const y = heightOf(scale);
  return (
    <>
      <Frame {...props} scale={scale} left={left} right={0} bare={bare} />
      {series.map((s, at) =>
        s.values.map((value, i) => {
          if (value === null) return null;
          const x = left + (i + 0.5) * band - group / 2 + at * (w + gap);
          return (
            <g key={`${at}:${i}`} className={`kasten-w-s${at}`}>
              {value !== 0 && <path className="kasten-w-chart-fill" d={barPath(x, w, y(0), y(value))} />}
              {bare && (
                <text className="kasten-w-chart-value" x={x + w / 2} y={value < 0 ? y(value) + 13 : y(value) - 5} textAnchor="middle">
                  {say(value)}
                </text>
              )}
            </g>
          );
        }),
      )}
      <Ground scale={scale} left={left} to={width} />
    </>
  );
}

/** Whether bars lie better on their side: one series with names too long to stand under them. */
export function liesDown({ labels, series, time }: Drawing, width: number): boolean {
  const longest = Math.max(...labels.map((l) => widthOf(l.short)));
  return !time && series.length === 1 && labels.length <= 13 && series[0]!.values.every((v) => (v ?? 0) >= 0) && longest + 6 > width / labels.length;
}

export const lyingRow = (count: number): number => Math.max(24, Math.min(34, Math.floor(HEIGHT / count)));

/** Bars on their side, the name before each and its number after it. */
export function LyingBars({ drawing, width, active, say }: MarksProps) {
  const values = drawing.series[0]!.values;
  const row = lyingRow(values.length);
  const thick = Math.min(16, row - 10);
  const names = Math.min(width * 0.4, Math.max(...drawing.labels.map((l) => widthOf(l.short))) + 10);
  const numbers = Math.max(...values.map((v) => (v === null ? 0 : widthOf(say(v))))) + 8;
  const room = Math.max(8, width - names - numbers);
  const most = Math.max(...values.map((v) => v ?? 0)) || 1;
  return drawing.labels.map((label, i) => {
    const value = values[i] ?? null;
    const middle = (i + 0.5) * row;
    const long = ((value ?? 0) / most) * room;
    const r = Math.min(4, long);
    const words = cut(label.short, names - 10);
    return (
      <g key={i} className="kasten-w-s0">
        {active === i && <rect className="kasten-w-chart-band" x={0} y={i * row} width={width} height={row} rx={4} />}
        <text className="kasten-w-chart-name" x={names - 10} y={middle} dy="0.35em" textAnchor="end">
          {words !== label.full && <title>{label.full}</title>}
          {words}
        </text>
        {long > 0 && <path className="kasten-w-chart-fill" d={`M${names} ${middle - thick / 2}h${long - r}q${r} 0 ${r} ${r}v${thick - 2 * r}q0 ${r} ${-r} ${r}h${r - long}Z`} />}
        {value !== null && (
          <text className="kasten-w-chart-value" x={names + long + 6} y={middle} dy="0.35em">
            {say(value)}
          </text>
        )}
      </g>
    );
  });
}

const lastOf = (values: readonly (number | null)[]) => values.reduce<number>((last, v, i) => (v === null ? last : i), -1);

/** The names at the ends of the lines, when each has room beside its own; else the names stand over the chart. */
export function endNames(drawing: Drawing, width: number): boolean {
  const { series, labels } = drawing;
  if (series.length < 2 || series.length > 4 || width < 340) return false;
  const y = heightOf(scaleOf(valuesOf(drawing), false));
  if (series.some((s) => lastOf(s.values) !== labels.length - 1)) return false;
  const ends = series.map((s) => y(s.values.at(-1)!)).sort((a, b) => a - b);
  return ends.every((end, i) => i === 0 || end - ends[i - 1]! >= 16);
}

export function Lines(props: MarksProps) {
  const { drawing, width, active, say } = props;
  const { labels, series } = drawing;
  const { scale, ends, left, right } = lineLayout(drawing, width, say);
  const named = series.length > 1;
  const y = heightOf(scale);
  const band = (width - left - right) / labels.length;
  const x = (i: number) => left + (i + 0.5) * band;
  return (
    <>
      <Frame {...props} scale={scale} left={left} right={right} />
      {scale.min <= 0 && <Ground scale={scale} left={left} to={width - right} />}
      {series.map((s, at) => {
        const last = lastOf(s.values);
        // A gap in the values is a gap in the line.
        const path = s.values.map((v, i) => (v === null ? "" : `${i > 0 && s.values[i - 1] !== null ? "L" : "M"}${x(i)} ${y(v)}`)).join("");
        const alone = s.values.map((v, i) => v !== null && (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null);
        return (
          <g key={at} className={`kasten-w-s${at}`}>
            <path className="kasten-w-chart-stroke" d={path} />
            {s.values.map((v, i) => v !== null && (i === last || i === active || alone[i]) && <circle key={i} className="kasten-w-chart-dot" cx={x(i)} cy={y(v)} r={4} />)}
            {last >= 0 && ends[at] && (
              <text className={named ? "kasten-w-chart-name" : "kasten-w-chart-value"} x={x(last) + 9} y={y(s.values[last]!)} dy="0.35em">
                {ends[at] !== s.name && named && <title>{s.name}</title>}
                {ends[at]}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

export const PIE = 168;

export function Slices({ drawing, active, onActive }: { drawing: Drawing; active: number | null; onActive(at: number | null): void }) {
  const values = drawing.series[0]!.values.map((v) => v ?? 0);
  const whole = values.reduce((a, b) => a + b, 0);
  const r = PIE / 2 - 2;
  const at = (part: number) => `${PIE / 2 + r * Math.sin(part * 2 * Math.PI)} ${PIE / 2 - r * Math.cos(part * 2 * Math.PI)}`;
  let from = 0;
  return values.map((value, i) => {
    const start = from;
    from += value / whole;
    if (value === 0) return null;
    const hover = { onPointerEnter: () => onActive(i), className: `kasten-w-chart-slice kasten-w-s${i}${active !== null && active !== i ? " is-behind" : ""}` };
    // An arc all the way round begins where it ends, and would draw nothing.
    if (value === whole) return <circle key={i} {...hover} cx={PIE / 2} cy={PIE / 2} r={r} />;
    return <path key={i} {...hover} d={`M${PIE / 2} ${PIE / 2}L${at(start)}A${r} ${r} 0 ${value / whole > 0.5 ? 1 : 0} 1 ${at(from)}Z`} />;
  });
}
